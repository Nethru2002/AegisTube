import { BRIDGE_CHANNELS } from '@/shared/constants';
import { ExtensionSettings, MainWorldConfigPayload } from '@/shared/types';

export interface ChannelMetadataEvent {
  channelId: string;
  channelName: string | null;
}

interface TelemetryEventDetail {
  type: string;
  count?: number;
}

export class MainWorldBridge {
  private initialized = false;
  private onChannelDetected?: (meta: ChannelMetadataEvent) => void;

  public start(
    settings: ExtensionSettings,
    channelWhitelisted: boolean,
    onChannelDetected?: (meta: ChannelMetadataEvent) => void
  ): void {
    this.onChannelDetected = onChannelDetected;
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
      }
    });

    window.addEventListener(BRIDGE_CHANNELS.CHANNEL_METADATA, (event: Event) => {
      const detail = (event as CustomEvent<ChannelMetadataEvent>).detail;
      if (detail?.channelId && this.onChannelDetected) {
        this.onChannelDetected(detail);
      }
    });
  }

  public syncConfig(settings: ExtensionSettings, channelWhitelisted = false): void {
    const payload: MainWorldConfigPayload = {
      enabled: settings.enabled,
      adGuardEnabled: settings.adGuardEnabled && !channelWhitelisted,
      jsonPrunerEnabled: settings.jsonPrunerEnabled && !channelWhitelisted,
      codecPreference: settings.codecPreference,
      preferredQuality: settings.media.preferredQuality,
      preventBackgroundPause: settings.media.preventBackgroundPause
    };

    window.dispatchEvent(
      new CustomEvent(BRIDGE_CHANNELS.CONFIG_SYNC, {
        detail: payload
      })
    );
  }
}