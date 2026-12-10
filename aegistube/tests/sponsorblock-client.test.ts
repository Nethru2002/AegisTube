import { describe, expect, it, vi, beforeEach } from 'vitest';
import { SponsorBlockClient } from '@/background/sponsorblock-client';

describe('SponsorBlockClient Cache & Network', () => {
  let client: SponsorBlockClient;

  beforeEach(() => {
    client = new SponsorBlockClient();
    vi.restoreAllMocks();
  });

  it('returns empty array on 404 response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        status: 404,
        ok: false
      })
    );

    const segments = await client.fetchSegments('dQw4w9WgXcQ', ['sponsor']);
    expect(segments).toEqual([]);
  });

  it('caches successful API responses and avoids duplicate network requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => [
        {
          videoID: 'dQw4w9WgXcQ',
          segments: [
            {
              UUID: 'seg1',
              category: 'sponsor',
              actionType: 'skip',
              segment: [10, 25],
              videoDuration: 200,
              locked: 1,
              votes: 5,
              description: ''
            }
          ]
        }
      ]
    });

    vi.stubGlobal('fetch', fetchMock);

    const first = await client.fetchSegments('dQw4w9WgXcQ', ['sponsor']);
    const second = await client.fetchSegments('dQw4w9WgXcQ', ['sponsor']);

    expect(first).toHaveLength(1);
    expect(first[0].UUID).toBe('seg1');
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});