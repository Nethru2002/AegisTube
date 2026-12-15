import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SubscriptionManager } from '@/background/subscription-manager';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import * as storage from '@/shared/storage';
import { ExtensionSettings } from '@/shared/types';

describe('SubscriptionManager', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches enabled filter subscriptions, counts rules, and combines active texts', async () => {
    const settings: ExtensionSettings = structuredClone(DEFAULT_SETTINGS);
    settings.network.subscriptions = [
      {
        id: 'sub-1',
        name: 'YouTube Clean',
        url: 'https://filters.example.com/yt.txt',
        enabled: true,
        lastUpdatedAt: 0,
        ruleCount: 0
      },
      {
        id: 'sub-2',
        name: 'Disabled List',
        url: 'https://filters.example.com/off.txt',
        enabled: false,
        lastUpdatedAt: 0,
        ruleCount: 0
      }
    ];

    vi.spyOn(storage, 'getSettings').mockResolvedValue(settings);
    const saveSpy = vi.spyOn(storage, 'saveSettings').mockResolvedValue(undefined);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        [
          '! Comment line',
          '||ads.example.com^$script',
          'youtube.com##.ad-box'
        ].join('\n')
    });
    vi.stubGlobal('fetch', fetchMock);

    const manager = new SubscriptionManager();
    const updated = await manager.refreshAll();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(updated[0].ruleCount).toBe(2);
    expect(updated[0].lastUpdatedAt).toBeGreaterThan(0);
    expect(updated[1].ruleCount).toBe(0);
    expect(saveSpy).toHaveBeenCalledTimes(1);

    const combined = await manager.getCombinedSubscriptionText(updated);
    expect(combined).toContain('||ads.example.com^$script');
    expect(combined).toContain('youtube.com##.ad-box');
  });
});