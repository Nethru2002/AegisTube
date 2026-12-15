import { BRIDGE_CHANNELS } from '@/shared/constants';
import { MainWorldConfigPayload } from '@/shared/types';
import { pruneYouTubePayload } from './json-pruner';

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
    codecPreference: 'auto',
    preferredQuality: 'auto',
    preventBackgroundPause: false
  };

  private readonly xhrUrls = new WeakMap<XMLHttpRequest, string>();
  private initialized = false;

  public updateConfig(next: MainWorldConfigPayload): void {
    this.config = next;
  }

  public install(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.installGlobalPropertyTrap('ytInitialPlayerResponse');
    this.installGlobalPropertyTrap('ytInitialData');
    this.installAntiAdblockPropertyTraps();
    this.installFetchInterceptor();
    this.installXhrInterceptor();
    this.installJsonParseInterceptor();
  }

  private shouldPrune(): boolean {
    return this.config.enabled && this.config.adGuardEnabled && this.config.jsonPrunerEnabled;
  }

  private isTargetEndpoint(url: string): boolean {
    return TARGET_API_PATHS.some((path) => url.includes(path));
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

  private installGlobalPropertyTrap(propName: string): void {
    const win = window as unknown as Record<string, unknown>;
    const descriptor = Object.getOwnPropertyDescriptor(win, propName);
    if (descriptor && !descriptor.configurable) return;

    let internalValue: unknown = win[propName];
    if (this.shouldPrune() && internalValue && typeof internalValue === 'object') {
      const result = pruneYouTubePayload(internalValue);
      internalValue = result.data;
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
            const result = pruneYouTubePayload(nextValue);
            internalValue = result.data;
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

      const response = await originalFetch(input, init);
      if (!self.shouldPrune() || !self.isTargetEndpoint(urlString) || !response.ok) {
        return response;
      }

      try {
        const cloned = response.clone();
        const json = (await cloned.json()) as unknown;
        const result = pruneYouTubePayload(json);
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
      Reflect.apply(origOpen, this, [method, url, ...rest]);
    };

    XMLHttpRequest.prototype.send = function (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null
    ): void {
      const targetUrl = self.xhrUrls.get(this) ?? '';
      if (self.shouldPrune() && self.isTargetEndpoint(targetUrl)) {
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
          try {
            const parsed = JSON.parse(rawText) as unknown;
            const result = pruneYouTubePayload(parsed);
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
              if (this.readyState === 4 && raw.length > 0 && self.shouldPrune()) {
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
              if (this.readyState === 4 && self.shouldPrune()) {
                if (typeof raw === 'string') {
                  ensurePruned(raw);
                  return cachedPrunedText ?? raw;
                }
                if (raw && typeof raw === 'object' && this.responseType === 'json') {
                  if (cachedPrunedObj === null) {
                    const result = pruneYouTubePayload(raw);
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
        const result = pruneYouTubePayload(parsed);
        self.emitTelemetry(result.removedCount);
        self.emitChannelMetadata(result.channelId, result.channelName);
        return result.data;
      }
      return parsed;
    };
  }
}