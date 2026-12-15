import { QUALITY_RANK } from '@/shared/constants';
import { MainWorldConfigPayload, QualityPreference } from '@/shared/types';

interface YouTubePlayerElement extends HTMLElement {
  getAvailableQualityLevels?: () => string[];
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (quality: string) => void;
  setPlaybackQualityRange?: (min: string, max?: string) => void;
  getVideoData?: () => { video_id?: string };
}

export class MediaController {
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

  private initialized = false;
  private lastQualityLockKey = '';
  private qualityCheckTimer: number | null = null;

  public updateConfig(next: MainWorldConfigPayload): void {
    const qualityChanged = this.config.preferredQuality !== next.preferredQuality;
    this.config = next;
    if (qualityChanged) {
      this.lastQualityLockKey = '';
      this.scheduleQualityCheck();
    }
  }

  public install(): void {
    if (this.initialized) return;
    this.initialized = true;

    this.installCodecFilter();
    this.installVisibilityGuard();
    this.installQualityMonitor();
  }

  private isMimeAllowedByCodecPolicy(mimeType: string): boolean {
    if (!this.config.enabled || this.config.codecPreference === 'auto') {
      return true;
    }

    const lower = mimeType.toLowerCase();
    if (!lower.startsWith('video/') || !lower.includes('codecs=')) {
      return true;
    }

    const isAv1 = lower.includes('av01');
    const isVp9 = lower.includes('vp9') || lower.includes('vp09') || lower.includes('vp8');
    const isH264 = lower.includes('avc1') || lower.includes('avc3');

    switch (this.config.codecPreference) {
      case 'h264':
        return !isAv1 && !isVp9;
      case 'vp9':
        return !isAv1;
      case 'av1':
        return isAv1 || isH264;
      default:
        return true;
    }
  }

  private installCodecFilter(): void {
    const self = this;

    if (typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function') {
      const origIsTypeSupported = MediaSource.isTypeSupported.bind(MediaSource);
      MediaSource.isTypeSupported = (mimeType: string): boolean => {
        if (!self.isMimeAllowedByCodecPolicy(mimeType)) {
          return false;
        }
        return origIsTypeSupported(mimeType);
      };
    }

    const origCanPlayType = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (
      this: HTMLMediaElement,
      type: string
    ): CanPlayTypeResult {
      if (!self.isMimeAllowedByCodecPolicy(type)) {
        return '';
      }
      return origCanPlayType.call(this, type);
    };
  }

  private installVisibilityGuard(): void {
    const self = this;

    const origHiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    if (origHiddenDesc?.get) {
      try {
        Object.defineProperty(document, 'hidden', {
          configurable: true,
          get: () => {
            if (self.config.enabled && self.config.preventBackgroundPause) {
              return false;
            }
            return Boolean(origHiddenDesc.get?.call(document));
          }
        });
      } catch {
      }
    }

    const origVisDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
    if (origVisDesc?.get) {
      try {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => {
            if (self.config.enabled && self.config.preventBackgroundPause) {
              return 'visible';
            }
            return String(origVisDesc.get?.call(document) ?? 'visible');
          }
        });
      } catch {
      }
    }

    const wrapAddEventListener = (target: EventTarget) => {
      const origAdd = target.addEventListener;
      target.addEventListener = function (
        this: EventTarget,
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | AddEventListenerOptions
      ): void {
        if (
          listener &&
          (type === 'visibilitychange' || type === 'webkitvisibilitychange')
        ) {
          const wrapped: EventListener = (evt) => {
            if (self.config.enabled && self.config.preventBackgroundPause) {
              return;
            }
            if (typeof listener === 'function') {
              listener.call(this, evt);
            } else {
              listener.handleEvent(evt);
            }
          };
          origAdd.call(this, type, wrapped, options);
          return;
        }
        origAdd.call(this, type, listener, options);
      };
    };

    wrapAddEventListener(document);
    wrapAddEventListener(window);
  }

  private installQualityMonitor(): void {
    window.addEventListener('yt-navigate-finish', () => {
      this.lastQualityLockKey = '';
      this.scheduleQualityCheck();
    });

    document.addEventListener(
      'loadedmetadata',
      (evt) => {
        if (evt.target instanceof HTMLVideoElement) {
          this.scheduleQualityCheck();
        }
      },
      true
    );
  }

  private scheduleQualityCheck(): void {
    if (this.qualityCheckTimer !== null) {
      window.clearTimeout(this.qualityCheckTimer);
    }
    this.qualityCheckTimer = window.setTimeout(() => {
      this.qualityCheckTimer = null;
      this.applyPreferredQuality();
    }, 350);
  }

  private applyPreferredQuality(): void {
    if (!this.config.enabled || this.config.preferredQuality === 'auto') {
      return;
    }

    const player = document.querySelector<YouTubePlayerElement>('#movie_player');
    if (!player || typeof player.getAvailableQualityLevels !== 'function') {
      return;
    }

    if (player.classList.contains('ad-showing')) {
      return;
    }

    const videoId = player.getVideoData?.()?.video_id ?? window.location.href;
    const lockKey = `${videoId}:${this.config.preferredQuality}`;
    if (this.lastQualityLockKey === lockKey) {
      return;
    }

    const available = player.getAvailableQualityLevels();
    if (!Array.isArray(available) || available.length === 0) {
      return;
    }

    const target = this.pickTargetQuality(available, this.config.preferredQuality);
    if (!target) {
      return;
    }

    this.lastQualityLockKey = lockKey;

    try {
      if (typeof player.setPlaybackQualityRange === 'function') {
        player.setPlaybackQualityRange(target, target);
      }
      if (typeof player.setPlaybackQuality === 'function') {
        player.setPlaybackQuality(target);
      }
    } catch {
    }
  }

  private pickTargetQuality(
    available: string[],
    preferred: QualityPreference
  ): string | null {
    const cleanAvailable = available.filter((q) => q !== 'auto');
    if (cleanAvailable.length === 0) return null;

    if (preferred === 'highres') {
      return cleanAvailable[0];
    }

    const targetRank = QUALITY_RANK.indexOf(preferred);
    if (targetRank === -1) {
      return cleanAvailable[0];
    }

    for (let i = targetRank; i < QUALITY_RANK.length; i += 1) {
      const candidate = QUALITY_RANK[i];
      if (cleanAvailable.includes(candidate)) {
        return candidate;
      }
    }

    return cleanAvailable[cleanAvailable.length - 1];
  }
}