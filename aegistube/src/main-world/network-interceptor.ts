import { BRIDGE_CHANNELS } from '@/shared/constants';
import { MainWorldConfigPayload } from '@/shared/types';
import { pruneYouTubePayload } from './json-pruner';
import { ScriptletRunner } from './scriptlet-runner';
import { SsaiHeuristicMonitor } from './ssai-heuristic';
import {
  parseIsoBmffEmsgCues,
  stripDashManifest,
  stripHlsManifest
} from './ssai-stream-stripper';

const TARGET_API_PATHS = [
  '/youtubei/v1/player',
  '/youtubei/v1/next',
  '/youtubei/v1/browse',
  '/youtubei/v1/search',
  '/youtubei/v1/get_watch'
] as const;

export class NetworkInterceptor {
  private config: MainWorldConfigPayload = {
    enabled: true,
    adGuardEnabled: true,
    jsonPrunerEnabled: true,
    ssaiStripperEnabled: true,
    codecPreference: 'auto',
    preferredQuality: 'auto',
    preventBackgroundPause: false,
    scriptlets: []
  };

  private readonly xhrUrls = new WeakMap<XMLHttpRequest, string>();
  private readonly seenCueIds = new Set<number>();
  private readonly scriptletRunner = new ScriptletRunner();
  private readonly ssaiMonitor = new SsaiHeuristicMonitor();
  private initialized = false;

  public updateConfig(next: MainWorldConfigPayload): void {
    this.config = next;
    this.ssaiMonitor.setEnabled(
      next.enabled && next.adGuardEnabled && next.ssaiStripperEnabled
    );
    if (next.enabled && next.adGuardEnabled && next.scriptlets.length > 0) {
      this.scriptletRunner.apply(next.scriptlets);
    }
  }

  public install(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.ssaiMonitor.start();
    this.installGlobalPropertyTrap('ytInitialPlayerResponse');
    this.installGlobalPropertyTrap('ytInitialData');
    this.installAntiAdblockPropertyTraps();
    this.installFetchInterceptor();
    this.installXhrInterceptor();
    this.installJsonParseInterceptor();
    this.installMediaSourceInspector();
  }

  private shouldPrune(): boolean {
    return this.config.enabled && this.config.adGuardEnabled && this.config.jsonPrunerEnabled;
  }

  private shouldStripSsai(): boolean {
    return this.config.enabled && this.config.adGuardEnabled && this.config.ssaiStripperEnabled;
  }

  private isTargetEndpoint(url: string): boolean {
    return TARGET_API_PATHS.some((path) => url.includes(path));
  }

  private isManifestUrl(url: string): boolean {
    return (
      url.includes('manifest.googlevideo.com') ||
      url.includes('.m3u8') ||
      url.includes('.mpd')
    );
  }

  private extractMainDuration(payload: unknown): number | null {
    if (!payload || typeof payload !== 'object') return null;
    const record = payload as Record<string, unknown>;
    const videoDetails = record.videoDetails as Record<string, unknown> | undefined;
    if (!videoDetails) return null;
    const rawLen = Number(videoDetails.lengthSeconds);
    return Number.isFinite(rawLen) && rawLen > 0 ? rawLen : null;
  }

  private applyDynamicJsonPrune(obj: unknown): void {
    if (!obj || typeof obj !== 'object') return;
    for (const dottedPath of this.scriptletRunner.getDynamicPrunePaths()) {
      const parts = dottedPath.split('.').filter(Boolean);
      let cursor: unknown = obj;
      for (let i = 0; i < parts.length - 1; i += 1) {
        if (!cursor || typeof cursor !== 'object') {
          cursor = null;
          break;
        }
        cursor = (cursor as Record<string, unknown>)[parts[i]];
      }
      if (cursor && typeof cursor === 'object') {
        delete (cursor as Record<string, unknown>)[parts[parts.length - 1]];
      }
    }
  }

  private checkHardPlayerBlock(payload: unknown): void {
    if (!payload || typeof payload !== 'object') return;
    const record = payload as Record<string, unknown>;
    const playability = record.playabilityStatus as Record<string, unknown> | undefined;
    if (!playability) return;

    const status = String(playability.status ?? '');
    const reason = String(playability.reason ?? '');
    if (
      status === 'LOGIN_REQUIRED' ||
      status === 'UNPLAYABLE' ||
      /ad\s*blocker|bot|confirm\s*you/i.test(reason)
    ) {
      window.dispatchEvent(
        new CustomEvent(BRIDGE_CHANNELS.PLAYER_BLOCKED, {
          detail: { status, reason }
        })
      );
    }
  }

  private emitTelemetry(removedCount: number): void {
    if (removedCount <= 0) return;
    window.dispatchEvent(
      new CustomEvent(BRIDGE_CHANNELS.TELEMETRY_EVENT, {
        detail: {
          type: 'PRUNED_AD_PAYLOAD',
          count: removedCount
        }
      })
    );
  }

  private emitChannelMetadata(channelId: string | null, channelName: string | null): void {
    if (!channelId) return;
    window.dispatchEvent(
      new CustomEvent(BRIDGE_CHANNELS.CHANNEL_METADATA, {
        detail: { channelId, channelName }
      })
    );
  }

  private installMediaSourceInspector(): void {
    window.addEventListener('yt-navigate-finish', () => {
      this.seenCueIds.clear();
    });

    if (typeof SourceBuffer === 'undefined' || !SourceBuffer.prototype.appendBuffer) {
      return;
    }

    const origAppend = SourceBuffer.prototype.appendBuffer;
    const self = this;

    SourceBuffer.prototype.appendBuffer = function (
      this: SourceBuffer,
      data: BufferSource
    ): void {
      if (self.shouldStripSsai()) {
        try {
          const cues = parseIsoBmffEmsgCues(data);
          for (const cue of cues) {
            if (self.seenCueIds.size > 500) {
              self.seenCueIds.clear();
            }
            if (!self.seenCueIds.has(cue.id)) {
              self.seenCueIds.add(cue.id);
              self.emitTelemetry(1);
              window.dispatchEvent(
                new CustomEvent(BRIDGE_CHANNELS.TELEMETRY_EVENT, {
                  detail: {
                    type: 'SSAI_CUE_DETECTED',
                    count: 1,
                    durationSeconds: cue.durationSeconds
                  }
                })
              );
            }
          }
        } catch {
        }
      }
      origAppend.call(this, data);
    };
  }

  private installGlobalPropertyTrap(propName: string): void {
    const win = window as unknown as Record<string, unknown>;
    const descriptor = Object.getOwnPropertyDescriptor(win, propName);
    if (descriptor && !descriptor.configurable) return;

    let internalValue: unknown = win[propName];
    if (this.shouldPrune() && internalValue && typeof internalValue === 'object') {
      this.applyDynamicJsonPrune(internalValue);
      const result = pruneYouTubePayload(internalValue);
      internalValue = result.data;
      const mainLen = this.extractMainDuration(internalValue);
      if (mainLen) this.ssaiMonitor.setExpectedMainDuration(mainLen);
      this.checkHardPlayerBlock(internalValue);
      this.emitTelemetry(result.removedCount);
      this.emitChannelMetadata(result.channelId, result.channelName);
    }

    try {
      Object.defineProperty(win, propName, {
        configurable: true,
        enumerable: true,
        get: () => internalValue,
        set: (nextValue: unknown) => {
          if (this.shouldPrune() && nextValue && typeof nextValue === 'object') {
            this.applyDynamicJsonPrune(nextValue);
            const result = pruneYouTubePayload(nextValue);
            internalValue = result.data;
            const mainLen = this.extractMainDuration(internalValue);
            if (mainLen) this.ssaiMonitor.setExpectedMainDuration(mainLen);
            this.checkHardPlayerBlock(internalValue);
            this.emitTelemetry(result.removedCount);
            this.emitChannelMetadata(result.channelId, result.channelName);
          } else {
            internalValue = nextValue;
          }
        }
      });
    } catch {
    }
  }

  private installAntiAdblockPropertyTraps(): void {
    const trapFlag = (target: object, prop: string, forcedValue: unknown) => {
      const desc = Object.getOwnPropertyDescriptor(target, prop);
      if (desc && !desc.configurable) return;
      try {
        Object.defineProperty(target, prop, {
          configurable: true,
          get: () => forcedValue,
          set: () => {}
        });
      } catch {
      }
    };

    const origDefineProperty = Object.defineProperty;
    Object.defineProperty = <T>(
      obj: T,
      prop: PropertyKey,
      attributes: PropertyDescriptor & ThisType<unknown>
    ): T => {
      if (
        this.config.enabled &&
        this.config.adGuardEnabled &&
        (prop === 'ad_block_detected' || prop === 'isAdBlockActive')
      ) {
        if ('value' in attributes) {
          attributes.value = false;
        } else if ('get' in attributes) {
          attributes.get = () => false;
        }
      }
      return origDefineProperty.call(Object, obj, prop, attributes) as T;
    };

    trapFlag(window, 'ad_block_detected', false);
  }

  private installFetchInterceptor(): void {
    const originalFetch = window.fetch.bind(window);
    const self = this;

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const urlString =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;

      if (self.shouldStripSsai()) {
        self.ssaiMonitor.notifyUrlSignal(urlString);
      }

      const response = await originalFetch(input, init);
      if (!response.ok) return response;

      if (self.shouldStripSsai() && self.isManifestUrl(urlString)) {
        try {
          const text = await response.clone().text();
          let modified = text;
          let stripped = 0;

          if (text.includes('#EXTM3U')) {
            const hlsRes = stripHlsManifest(text);
            modified = hlsRes.text;
            stripped = hlsRes.strippedSegments;
          } else if (text.includes('<MPD')) {
            const dashRes = stripDashManifest(text);
            modified = dashRes.text;
            stripped = dashRes.strippedPeriods;
          }

          if (stripped > 0) {
            self.emitTelemetry(stripped);
            const headers = new Headers(response.headers);
            headers.delete('content-length');
            return new Response(modified, {
              status: response.status,
              statusText: response.statusText,
              headers
            });
          }
        } catch {
          return response;
        }
      }

      if (!self.shouldPrune() || !self.isTargetEndpoint(urlString)) {
        return response;
      }

      try {
        const cloned = response.clone();
        const json = (await cloned.json()) as unknown;
        self.applyDynamicJsonPrune(json);
        const result = pruneYouTubePayload(json);
        const mainLen = self.extractMainDuration(result.data);
        if (mainLen) self.ssaiMonitor.setExpectedMainDuration(mainLen);
        self.checkHardPlayerBlock(result.data);
        self.emitChannelMetadata(result.channelId, result.channelName);

        if (result.removedCount === 0) {
          return response;
        }

        self.emitTelemetry(result.removedCount);
        const headers = new Headers(response.headers);
        headers.delete('content-length');

        return new Response(JSON.stringify(result.data), {
          status: response.status,
          statusText: response.statusText,
          headers
        });
      } catch {
        return response;
      }
    };
  }

  private installXhrInterceptor(): void {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    const self = this;

    XMLHttpRequest.prototype.open = function (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ): void {
      const urlStr = typeof url === 'string' ? url : url.href;
      self.xhrUrls.set(this, urlStr);
      if (self.shouldStripSsai()) {
        self.ssaiMonitor.notifyUrlSignal(urlStr);
      }
      Reflect.apply(origOpen, this, [method, url, ...rest]);
    };

    XMLHttpRequest.prototype.send = function (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null
    ): void {
      const targetUrl = self.xhrUrls.get(this) ?? '';
      const isApi = self.shouldPrune() && self.isTargetEndpoint(targetUrl);
      const isManifest = self.shouldStripSsai() && self.isManifestUrl(targetUrl);

      if (isApi || isManifest) {
        const origResponseTextDesc = Object.getOwnPropertyDescriptor(
          XMLHttpRequest.prototype,
          'responseText'
        );
        const origResponseDesc = Object.getOwnPropertyDescriptor(
          XMLHttpRequest.prototype,
          'response'
        );

        let cachedPrunedText: string | null = null;
        let cachedPrunedObj: unknown = null;

        const ensurePruned = (rawText: string) => {
          if (cachedPrunedText !== null) return;
          if (isManifest) {
            if (rawText.includes('#EXTM3U')) {
              const res = stripHlsManifest(rawText);
              cachedPrunedText = res.text;
              self.emitTelemetry(res.strippedSegments);
              return;
            }
            if (rawText.includes('<MPD')) {
              const res = stripDashManifest(rawText);
              cachedPrunedText = res.text;
              self.emitTelemetry(res.strippedPeriods);
              return;
            }
          }
          try {
            const parsed = JSON.parse(rawText) as unknown;
            self.applyDynamicJsonPrune(parsed);
            const result = pruneYouTubePayload(parsed);
            const mainLen = self.extractMainDuration(result.data);
            if (mainLen) self.ssaiMonitor.setExpectedMainDuration(mainLen);
            self.checkHardPlayerBlock(result.data);
            self.emitChannelMetadata(result.channelId, result.channelName);
            if (result.removedCount > 0) {
              self.emitTelemetry(result.removedCount);
              cachedPrunedObj = result.data;
              cachedPrunedText = JSON.stringify(result.data);
            } else {
              cachedPrunedObj = parsed;
              cachedPrunedText = rawText;
            }
          } catch {
            cachedPrunedText = rawText;
          }
        };

        if (origResponseTextDesc?.get) {
          Object.defineProperty(this, 'responseText', {
            configurable: true,
            get: () => {
              const raw = String(origResponseTextDesc.get?.call(this) ?? '');
              if (this.readyState === 4 && raw.length > 0) {
                ensurePruned(raw);
                return cachedPrunedText ?? raw;
              }
              return raw;
            }
          });
        }

        if (origResponseDesc?.get) {
          Object.defineProperty(this, 'response', {
            configurable: true,
            get: () => {
              const raw = origResponseDesc.get?.call(this);
              if (this.readyState === 4) {
                if (typeof raw === 'string') {
                  ensurePruned(raw);
                  return cachedPrunedText ?? raw;
                }
                if (isApi && raw && typeof raw === 'object' && this.responseType === 'json') {
                  if (cachedPrunedObj === null) {
                    self.applyDynamicJsonPrune(raw);
                    const result = pruneYouTubePayload(raw);
                    const mainLen = self.extractMainDuration(result.data);
                    if (mainLen) self.ssaiMonitor.setExpectedMainDuration(mainLen);
                    self.checkHardPlayerBlock(result.data);
                    self.emitTelemetry(result.removedCount);
                    cachedPrunedObj = result.data;
                  }
                  return cachedPrunedObj;
                }
              }
              return raw;
            }
          });
        }
      }

      origSend.call(this, body);
    };
  }

  private installJsonParseInterceptor(): void {
    const origParse = JSON.parse;
    const self = this;

    JSON.parse = function (
      text: string,
      reviver?: (this: unknown, key: string, value: unknown) => unknown
    ): unknown {
      const parsed = origParse.call(JSON, text, reviver) as unknown;
      if (
        self.shouldPrune() &&
        parsed &&
        typeof parsed === 'object' &&
        ('adPlacements' in parsed || 'playerAds' in parsed || 'adSlots' in parsed)
      ) {
        self.applyDynamicJsonPrune(parsed);
        const result = pruneYouTubePayload(parsed);
        const mainLen = self.extractMainDuration(result.data);
        if (mainLen) self.ssaiMonitor.setExpectedMainDuration(mainLen);
        self.checkHardPlayerBlock(result.data);
        self.emitTelemetry(result.removedCount);
        self.emitChannelMetadata(result.channelId, result.channelName);
        return result.data;
      }
      return parsed;
    };
  }
}