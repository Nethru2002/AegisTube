import { STORAGE_KEYS } from '@/shared/constants';
import { getSettings, saveSettings } from '@/shared/storage';
import { FilterSubscription } from '@/shared/types';

type SubscriptionCacheMap = Record<string, string>;

export class SubscriptionManager {
  public async getCombinedSubscriptionText(
    subscriptions: FilterSubscription[]
  ): Promise<string> {
    const enabled = subscriptions.filter((sub) => sub.enabled);
    if (enabled.length === 0) return '';

    const cache = await this.loadCache();
    return enabled
      .map((sub) => cache[sub.id] ?? '')
      .filter(Boolean)
      .join('\n');
  }

  public async refreshAll(): Promise<FilterSubscription[]> {
    const settings = await getSettings();
    const cache = await this.loadCache();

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
          cache[sub.id] = text;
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

    await chrome.storage.local.set({ [STORAGE_KEYS.SUBSCRIPTION_CACHE]: cache });
    await saveSettings(settings);
    return settings.network.subscriptions;
  }

  private async loadCache(): Promise<SubscriptionCacheMap> {
    const raw = await chrome.storage.local.get(STORAGE_KEYS.SUBSCRIPTION_CACHE);
    return (raw[STORAGE_KEYS.SUBSCRIPTION_CACHE] as SubscriptionCacheMap | undefined) ?? {};
  }
}