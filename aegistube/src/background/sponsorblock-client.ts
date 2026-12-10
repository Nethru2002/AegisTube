import { SPONSORBLOCK_API_BASE } from '@/shared/constants';
import { sha256Hex } from '@/shared/crypto';
import { SponsorCategory, SponsorSegment, SponsorVideoRecord } from '@/shared/types';

interface CacheEntry {
  expiresAt: number;
  segments: SponsorSegment[];
}

export class SponsorBlockClient {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<SponsorSegment[]>>();
  private readonly ttlMs = 15 * 60 * 1000;
  private readonly maxEntries = 300;

  public async fetchSegments(
    videoId: string,
    categories: SponsorCategory[]
  ): Promise<SponsorSegment[]> {
    if (categories.length === 0) {
      return [];
    }

    const sortedCategories = [...categories].sort();
    const cacheKey = `${videoId}:${sortedCategories.join(',')}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.segments;
    }

    const pending = this.inflight.get(cacheKey);
    if (pending) {
      return pending;
    }

    const request = this.queryWithPrivacyPrefix(videoId, sortedCategories)
      .then((segments) => {
        this.setCache(cacheKey, segments);
        return segments;
      })
      .finally(() => {
        this.inflight.delete(cacheKey);
      });

    this.inflight.set(cacheKey, request);
    return request;
  }

  public pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) {
        this.cache.delete(key);
      }
    }
  }

  public clearCache(): void {
    this.cache.clear();
  }

  private setCache(key: string, segments: SponsorSegment[]): void {
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      expiresAt: Date.now() + this.ttlMs,
      segments
    });
  }

  private async queryWithPrivacyPrefix(
    videoId: string,
    categories: SponsorCategory[]
  ): Promise<SponsorSegment[]> {
    const fullHash = await sha256Hex(videoId);
    const prefix = fullHash.slice(0, 4);

    const url = new URL(`${SPONSORBLOCK_API_BASE}/skipSegments/${prefix}`);
    url.searchParams.set('categories', JSON.stringify(categories));
    url.searchParams.set('actionTypes', JSON.stringify(['skip', 'mute', 'full']));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    try {
      const response = await fetch(url.toString(), {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json'
        }
      });

      if (response.status === 404) {
        return [];
      }

      if (!response.ok) {
        throw new Error(`SponsorBlock HTTP ${response.status}`);
      }

      const payload = (await response.json()) as SponsorVideoRecord[];
      const match = payload.find((record) => record.videoID === videoId);
      if (!match || !Array.isArray(match.segments)) {
        return [];
      }

      return match.segments
        .filter((seg) => Array.isArray(seg.segment) && seg.segment.length === 2)
        .sort((a, b) => a.segment[0] - b.segment[0]);
    } finally {
      clearTimeout(timeout);
    }
  }
}