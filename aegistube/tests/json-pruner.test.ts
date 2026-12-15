import { describe, expect, it } from 'vitest';
import { pruneYouTubePayload } from '@/main-world/json-pruner';

describe('Main-World JSON Pruner', () => {
  it('strips ad arrays, enforcement modals, and extracts channel metadata', () => {
    const payload = {
      adPlacements: [{ adPlacementRenderer: {} }],
      playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
      videoDetails: {
        channelId: 'UCabc123XYZ',
        author: 'TechCreator'
      },
      auxiliaryUi: {
        messageRenderers: {
          enforcementMessageViewModel: { title: 'Ad blockers not allowed' },
          keepSafe: true
        }
      }
    };

    const result = pruneYouTubePayload(payload);
    const pruned = result.data as typeof payload;

    expect(result.removedCount).toBe(3);
    expect(result.channelId).toBe('UCabc123XYZ');
    expect(result.channelName).toBe('TechCreator');
    expect(pruned.adPlacements).toEqual([]);
    expect(pruned.playerAds).toEqual([]);
    expect(pruned.auxiliaryUi.messageRenderers.enforcementMessageViewModel).toBeUndefined();
    expect(pruned.auxiliaryUi.messageRenderers.keepSafe).toBe(true);
  });

  it('splices promoted richItemRenderer cards out of feed arrays', () => {
    const feed = {
      contents: [
        { richItemRenderer: { content: { adSlotRenderer: { id: 'ad1' } } } },
        { richItemRenderer: { content: { videoRenderer: { videoId: 'vid1' } } } }
      ]
    };

    const result = pruneYouTubePayload(feed);
    expect(result.removedCount).toBe(1);
    expect(feed.contents).toHaveLength(1);
    expect(feed.contents[0].richItemRenderer.content.videoRenderer?.videoId).toBe('vid1');
  });

  it('handles circular object references safely without stack overflow', () => {
    const cyclic: Record<string, unknown> = {
      adPlacements: [{ item: 1 }]
    };
    cyclic.self = cyclic;

    const result = pruneYouTubePayload(cyclic);
    expect(result.removedCount).toBe(1);
    expect(cyclic.adPlacements).toEqual([]);
  });
});