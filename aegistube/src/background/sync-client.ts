import {
  decryptSyncPayload,
  deriveSyncAuthToken,
  encryptSyncPayload,
  EncryptedEnvelope
} from '@/shared/e2ee-sync';
import { getSettings, getStats, saveSettings, saveStats } from '@/shared/storage';
import { ExtensionSettings, TelemetryStats } from '@/shared/types';

interface SyncServerRecord {
  client_id: string;
  settings_json: string;
  updated_at: number;
}

interface SyncedBundle {
  settings: Omit<ExtensionSettings, 'sync'>;
  stats: TelemetryStats;
}

export class SyncClient {
  private normalizeServerUrl(rawUrl: string): string {
    const url = new URL(rawUrl.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('Sync server URL must use http or https');
    }
    return url.toString().replace(/\/+$/, '');
  }

  public async pushProfile(): Promise<number> {
    const settings = await getSettings();
    const stats = await getStats();

    if (!settings.sync.syncId.trim()) {
      throw new Error('Sync ID is required');
    }
    if (settings.sync.passphrase.length < 8) {
      throw new Error('Passphrase must be at least 8 characters');
    }

    const baseUrl = this.normalizeServerUrl(settings.sync.serverUrl);
    const { sync: localSync, ...sanitizedSettings } = settings;
    const bundle: SyncedBundle = {
      settings: sanitizedSettings,
      stats
    };

    const envelope = await encryptSyncPayload(JSON.stringify(bundle), localSync.passphrase);
    const authToken = await deriveSyncAuthToken(localSync.syncId, localSync.passphrase);
    const timestamp = Date.now();

    const response = await fetch(`${baseUrl}/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({
        client_id: localSync.syncId,
        settings_json: JSON.stringify(envelope),
        updated_at: timestamp
      })
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(errBody || `Sync push failed (${response.status})`);
    }

    settings.sync.lastSyncedAt = timestamp;
    await saveSettings(settings);
    return timestamp;
  }

  public async pullProfile(): Promise<number> {
    const settings = await getSettings();

    if (!settings.sync.syncId.trim()) {
      throw new Error('Sync ID is required');
    }
    if (settings.sync.passphrase.length < 8) {
      throw new Error('Passphrase must be at least 8 characters');
    }

    const baseUrl = this.normalizeServerUrl(settings.sync.serverUrl);
    const authToken = await deriveSyncAuthToken(settings.sync.syncId, settings.sync.passphrase);

    const response = await fetch(
      `${baseUrl}/sync/pull?client_id=${encodeURIComponent(settings.sync.syncId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${authToken}`
        }
      }
    );

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(errBody || `Sync pull failed (${response.status})`);
    }

    const record = (await response.json()) as SyncServerRecord;
    const envelope = JSON.parse(record.settings_json) as EncryptedEnvelope;
    const plaintext = await decryptSyncPayload(envelope, settings.sync.passphrase);
    const bundle = JSON.parse(plaintext) as SyncedBundle;

    const mergedSettings: ExtensionSettings = {
      ...settings,
      ...bundle.settings,
      sync: {
        ...settings.sync,
        lastSyncedAt: record.updated_at || Date.now()
      }
    };

    await saveSettings(mergedSettings);
    if (bundle.stats) {
      await saveStats(bundle.stats);
    }

    return mergedSettings.sync.lastSyncedAt;
  }
}