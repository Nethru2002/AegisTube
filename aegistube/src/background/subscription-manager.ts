import { STORAGE_KEYS } from '@/shared/constants';
import { IndexedDBCache } from '@/shared/idb-cache';
import { getSettings, saveSettings } from '@/shared/storage';
import { FilterSubscription } from '@/shared/types';

type LegacySubscriptionCacheMap = Record<string, string>;

export class SubscriptionManager {
  private readonly idb = new IndexedDBCache(2500);
  private readonly memoryCache = new Map<string, string>();
  private migratedLegacy = false;

  public async getCombinedSubscriptionText(
    subscriptions: FilterSubscription[]
  ): Promise<string> {
    await this.migrateLegacyStorageIfNeeded();

    const enabled = subscriptions.filter((sub) => sub.enabled);
    if (enabled.length === 0) return '';

    const chunks = await Promise.all(
      enabled.map(async (sub) => {
        const memHit = this.memoryCache.get(sub.id);
        if (memHit !== undefined) return memHit;

        const idbHit = await this.idb.getSubscription(sub.id);
        if (idbHit !== null) {
          this.memoryCache.set(sub.id, idbHit);
          return idbHit;
        }
        return '';
      })
    );

    return chunks.filter(Boolean).join('\n');
  }

  public async refreshAll(): Promise<FilterSubscription[]> {
    await this.migrateLegacyStorageIfNeeded();

    const settings = await getSettings();
    const validIds = settings.network.subscriptions.map((s) => s.id);
    await this.idb.pruneSubscriptions(validIds);
    for (const key of this.memoryCache.keys()) {
      if (!validIds.includes(key)) {
        this.memoryCache.delete(key);
      }
    }

    for (const sub of settings.network.subscriptions) {
      if (!sub.enabled) continue;
      try {
        const url = new URL(sub.url);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
          const res = await fetch(url.toString(), { signal: controller.signal });
          if (!res.ok) continue;
          const text = await res.text();
          this.memoryCache.set(sub.id, text);
          await this.idb.setSubscription(sub.id, text);
          sub.lastUpdatedAt = Date.now();
          sub.ruleCount = text
            .split(/\r?\n/)
            .filter((l) => {
              const t = l.trim();
              return t.length > 0 && !t.startsWith('!') && !t.startsWith('[Adblock');
            }).length;
        } finally {
          clearTimeout(timer);
        }
      } catch {
      }
    }

    await saveSettings(settings);
    return settings.network.subscriptions;
  }

  private async migrateLegacyStorageIfNeeded(): Promise<void> {
    if (this.migratedLegacy || typeof chrome === 'undefined' || !chrome.storage?.local) {
      return;
    }
    this.migratedLegacy = true;

    try {
      const raw = await chrome.storage.local.get(STORAGE_KEYS.SUBSCRIPTION_CACHE);
      const legacyMap = raw[STORAGE_KEYS.SUBSCRIPTION_CACHE] as
        | LegacySubscriptionCacheMap
        | undefined;
      if (!legacyMap || typeof legacyMap !== 'object') return;

      for (const [id, text] of Object.entries(legacyMap)) {
        if (typeof text === 'string' && text.length > 0) {
          this.memoryCache.set(id, text);
          await this.idb.setSubscription(id, text);
        }
      }

      await chrome.storage.local.remove(STORAGE_KEYS.SUBSCRIPTION_CACHE);
    } catch {
    }
  }
}