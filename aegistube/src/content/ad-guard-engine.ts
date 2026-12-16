import { AD_CONTAINER_SELECTORS, SKIP_BUTTON_SELECTORS } from '@/shared/constants';
import { t } from '@/shared/i18n';
import { ContentFilterBundle, ExtensionSettings } from '@/shared/types';
import { ProceduralCosmeticEngine } from './procedural-cosmetic';
import { ShadowHud } from './shadow-hud';

export class AdGuardEngine {
  private observer: MutationObserver | null = null;
  private settings: ExtensionSettings;
  private readonly hud: ShadowHud;
  private readonly procedural = new ProceduralCosmeticEngine();
  private filterBundle: ContentFilterBundle = {
    cosmeticSelectors: [],
    cosmeticExceptions: [],
    proceduralRules: [],
    scriptlets: []
  };
  private channelWhitelisted = false;
  private wasInAdState = false;
  private savedMuteState = false;
  private savedPlaybackRate = 1;
  private lastAdCountedAt = 0;

  constructor(settings: ExtensionSettings, hud: ShadowHud) {
    this.settings = settings;
    this.hud = hud;
  }

  public setContentFilterBundle(bundle: ContentFilterBundle): void {
    this.filterBundle = bundle;
    this.procedural.setUserRules(bundle.proceduralRules);
    this.syncCustomCosmeticStylesheet();
    this.tick();
  }

  public start(): void {
    this.applyLayoutAttributes();
    this.syncCustomCosmeticStylesheet();
    if (this.observer) return;

    this.observer = new MutationObserver(() => {
      this.tick();
    });

    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'data-aegis-ssai-ad-active']
    });

    this.tick();
  }

  public updateSettings(settings: ExtensionSettings): void {
    this.settings = settings;
    this.applyLayoutAttributes();
    this.syncCustomCosmeticStylesheet();
    this.tick();
  }

  public setChannelWhitelisted(whitelisted: boolean): void {
    if (this.channelWhitelisted === whitelisted) return;
    this.channelWhitelisted = whitelisted;
    this.syncCustomCosmeticStylesheet();
    this.tick();
  }

  public stop(): void {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    const styleEl = document.getElementById('aegistube-user-cosmetics');
    if (styleEl) {
      styleEl.remove();
    }
  }

  private syncCustomCosmeticStylesheet(): void {
    const styleId = 'aegistube-user-cosmetics';
    const existing = document.getElementById(styleId);

    if (!this.settings.enabled || !this.settings.adGuardEnabled || this.channelWhitelisted) {
      if (existing) existing.remove();
      return;
    }

    const exceptionSet = new Set(this.filterBundle.cosmeticExceptions);
    const validSelectors: string[] = [];

    for (const selector of this.filterBundle.cosmeticSelectors) {
      if (exceptionSet.has(selector)) continue;
      try {
        if (typeof CSS !== 'undefined' && CSS.supports(`selector(${selector})`)) {
          validSelectors.push(selector);
        } else {
          document.querySelector(selector);
          validSelectors.push(selector);
        }
      } catch {
      }
    }

    if (validSelectors.length === 0) {
      if (existing) existing.remove();
      return;
    }

    const styleEl = existing ?? document.createElement('style');
    styleEl.id = styleId;
    styleEl.textContent = `${validSelectors.join(',\n')} { display: none !important; visibility: hidden !important; }`;
    if (!existing) {
      (document.head || document.documentElement).appendChild(styleEl);
    }
  }

  private applyLayoutAttributes(): void {
    const root = document.documentElement;
    const active = this.settings.enabled;
    root.setAttribute(
      'data-aegis-hide-shorts',
      String(active && this.settings.distraction.hideShorts)
    );
    root.setAttribute(
      'data-aegis-hide-comments',
      String(active && this.settings.distraction.hideComments)
    );
    root.setAttribute(
      'data-aegis-hide-recommendations',
      String(active && this.settings.distraction.hideRecommendations)
    );
    root.setAttribute(
      'data-aegis-zen-home',
      String(active && this.settings.distraction.zenHomepage)
    );
  }

  public tick(): void {
    if (!this.settings.enabled || !this.settings.adGuardEnabled || this.channelWhitelisted) {
      this.restorePlayerStateIfNeeded();
      return;
    }

    this.purgeDomAdContainers();
    this.handleVideoPlayerAds();

    if (this.settings.proceduralCosmeticsEnabled) {
      this.procedural.scheduleScan((neutralizedCount) => {
        void chrome.runtime.sendMessage({
          type: 'RECORD_AD_BLOCKED',
          count: neutralizedCount,
          estimatedSeconds: 5
        });
      });
    }
  }

  private purgeDomAdContainers(): void {
    for (const selector of AD_CONTAINER_SELECTORS) {
      const nodes = document.querySelectorAll<HTMLElement>(selector);
      nodes.forEach((node) => {
        if (node.dataset.aegisHidden !== '1') {
          node.dataset.aegisHidden = '1';
          node.style.setProperty('display', 'none', 'important');
        }
      });
    }
  }

  private handleVideoPlayerAds(): void {
    const player = document.querySelector<HTMLElement>('#movie_player');
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!player || !video) return;

    const isSsaiAdActive = document.documentElement.dataset.aegisSsaiAdActive === '1';
    const isAdShowing =
      player.classList.contains('ad-showing') ||
      player.classList.contains('ad-interrupting') ||
      isSsaiAdActive;

    if (isAdShowing) {
      if (!this.wasInAdState) {
        this.wasInAdState = true;
        this.savedMuteState = video.muted;
        this.savedPlaybackRate = video.playbackRate > 0 ? video.playbackRate : 1;

        const now = Date.now();
        if (now - this.lastAdCountedAt > 2500) {
          this.lastAdCountedAt = now;
          const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 15;
          void chrome.runtime.sendMessage({
            type: 'RECORD_AD_BLOCKED',
            count: 1,
            estimatedSeconds: Math.min(60, Math.round(duration))
          });
          if (this.settings.showToastNotifications) {
            this.hud.showToast(t('hudAdNeutralized', 'Ad stream neutralized'), '#38bdf8');
          }
        }
      }

      video.muted = true;

      if (this.settings.accelerateUnskippableAds) {
        try {
          const targetRate = Math.min(16, Math.max(1, this.settings.adAccelerationRate));
          if (video.playbackRate !== targetRate) {
            video.playbackRate = targetRate;
          }
        } catch {
        }
      }

      if (this.settings.autoSkipAds) {
        for (const selector of SKIP_BUTTON_SELECTORS) {
          const skipBtn = document.querySelector<HTMLElement>(selector);
          if (skipBtn && skipBtn.offsetParent !== null) {
            skipBtn.click();
            break;
          }
        }
      }
    } else {
      this.restorePlayerStateIfNeeded();
    }
  }

  private restorePlayerStateIfNeeded(): void {
    if (!this.wasInAdState) return;
    this.wasInAdState = false;

    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!video) return;

    video.muted = this.savedMuteState;
    try {
      video.playbackRate = this.savedPlaybackRate;
    } catch {
    }
  }
}