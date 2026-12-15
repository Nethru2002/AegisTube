import { BRIDGE_CHANNELS } from '@/shared/constants';
import { ExtensionSettings, MainWorldConfigPayload, ScriptletRule } from '@/shared/types';

export interface ChannelMetadataEvent {
  channelId: string;
  channelName: string | null;
}

export interface PlayerBlockedEvent {
  status: string;
  reason: string;
}

interface TelemetryEventDetail {
  type: string;
  count?: number;
  durationSeconds?: number;
}

export class MainWorldBridge {
  private initialized = false;
  private activeScriptlets: ScriptletRule[] = [];
  private onChannelDetected?: (meta: ChannelMetadataEvent) => void;
  private onPlayerBlocked?: (evt: PlayerBlockedEvent) => void;

  public start(
    settings: ExtensionSettings,
    channelWhitelisted: boolean,
    onChannelDetected?: (meta: ChannelMetadataEvent) => void,
    onPlayerBlocked?: (evt: PlayerBlockedEvent) => void
  ): void {
    this.ensureMainWorldLoaded();
    this.onChannelDetected = onChannelDetected;
    this.onPlayerBlocked = onPlayerBlocked;
    this.syncConfig(settings, channelWhitelisted);

    if (this.initialized) return;
    this.initialized = true;

    window.addEventListener(BRIDGE_CHANNELS.TELEMETRY_EVENT, (event: Event) => {
      const detail = (event as CustomEvent<TelemetryEventDetail>).detail;
      if (detail?.type === 'PRUNED_AD_PAYLOAD') {
        void chrome.runtime.sendMessage({
          type: 'RECORD_AD_BLOCKED',
          count: Math.max(1, detail.count ?? 1),
          estimatedSeconds: 15
        });
      } else if (detail?.type === 'SSAI_CUE_DETECTED') {
        void chrome.runtime.sendMessage({
          type: 'RECORD_AD_BLOCKED',
          count: 1,
          estimatedSeconds: Math.max(5, Math.round(detail.durationSeconds ?? 15))
        });
      }
    });

    window.addEventListener(BRIDGE_CHANNELS.CHANNEL_METADATA, (event: Event) => {
      const detail = (event as CustomEvent<ChannelMetadataEvent>).detail;
      if (detail?.channelId && this.onChannelDetected) {
        this.onChannelDetected(detail);
      }
    });

    window.addEventListener(BRIDGE_CHANNELS.PLAYER_BLOCKED, (event: Event) => {
      const detail = (event as CustomEvent<PlayerBlockedEvent>).detail;
      if (detail && this.onPlayerBlocked) {
        this.onPlayerBlocked(detail);
      }
    });
  }

  public setScriptlets(
    scriptlets: ScriptletRule[],
    settings: ExtensionSettings,
    channelWhitelisted: boolean
  ): void {
    this.activeScriptlets = scriptlets;
    this.syncConfig(settings, channelWhitelisted);
  }

  public syncConfig(settings: ExtensionSettings, channelWhitelisted = false): void {
    const payload: MainWorldConfigPayload = {
      enabled: settings.enabled,
      adGuardEnabled: settings.adGuardEnabled && !channelWhitelisted,
      jsonPrunerEnabled: settings.jsonPrunerEnabled && !channelWhitelisted,
      ssaiStripperEnabled: settings.ssaiStripperEnabled && !channelWhitelisted,
      codecPreference: settings.codecPreference,
      preferredQuality: settings.media.preferredQuality,
      preventBackgroundPause: settings.media.preventBackgroundPause,
      scriptlets: this.activeScriptlets
    };

    window.dispatchEvent(
      new CustomEvent(BRIDGE_CHANNELS.CONFIG_SYNC, {
        detail: payload
      })
    );
  }

  private ensureMainWorldLoaded(): void {
    if (document.documentElement.dataset.aegisMainWorld === '1') {
      return;
    }
    if (document.getElementById('aegistube-mv2-main-world')) {
      return;
    }

    try {
      const script = document.createElement('script');
      script.id = 'aegistube-mv2-main-world';
      script.src = chrome.runtime.getURL('main-world.js');
      (document.head || document.documentElement).appendChild(script);
    } catch {
    }
  }
}