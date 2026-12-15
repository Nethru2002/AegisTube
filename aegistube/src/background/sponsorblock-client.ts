import { SPONSORBLOCK_API_BASE } from '@/shared/constants';
import { sha256Hex } from '@/shared/crypto';
import { IndexedDBCache } from '@/shared/idb-cache';
import {
  SponsorCategory,
  SponsorSegment,
  SponsorSubmissionPayload,
  SponsorVideoRecord,
  SponsorVoteType
} from '@/shared/types';

interface CacheEntry {
  expiresAt: number;
  segments: SponsorSegment[];
}

export class SponsorBlockClient {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<SponsorSegment[]>>();
  private readonly idb = new IndexedDBCache(2500);
  private readonly memoryTtlMs = 15 * 60 * 1000;
  private readonly persistentTtlMs = 24 * 60 * 60 * 1000;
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

    const memoryHit = this.cache.get(cacheKey);
    if (memoryHit && memoryHit.expiresAt > Date.now()) {
      return memoryHit.segments;
    }

    const pending = this.inflight.get(cacheKey);
    if (pending) {
      return pending;
    }

    const request = this.resolveSegments(videoId, sortedCategories, cacheKey).finally(() => {
      this.inflight.delete(cacheKey);
    });

    this.inflight.set(cacheKey, request);
    return request;
  }

  public async submitSegment(
    payload: SponsorSubmissionPayload,
    userId: string
  ): Promise<SponsorSegment[]> {
    if (payload.endTime <= payload.startTime) {
      throw new Error('End time must be greater than start time');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(`${SPONSORBLOCK_API_BASE}/skipSegments`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          videoID: payload.videoId,
          userID: userId,
          videoDuration: payload.videoDuration ?? 0,
          userAgent: 'AegisTube/1.0.0',
          segments: [
            {
              segment: [
                Number(payload.startTime.toFixed(3)),
                Number(payload.endTime.toFixed(3))
              ],
              category: payload.category,
              actionType: payload.actionType,
              description: payload.description ?? ''
            }
          ]
        })
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(errText || `SponsorBlock submission failed (${response.status})`);
      }

      await this.invalidateVideo(payload.videoId);
      const created = (await response.json()) as SponsorSegment[];
      return Array.isArray(created) ? created : [];
    } finally {
      clearTimeout(timeout);
    }
  }

  public async voteSegment(
    uuid: string,
    voteType: SponsorVoteType,
    userId: string,
    videoId?: string
  ): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    try {
      const response = await fetch(`${SPONSORBLOCK_API_BASE}/voteOnSponsorTime`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          UUID: uuid,
          userID: userId,
          type: voteType
        })
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(errText || `Vote failed (${response.status})`);
      }

      if (videoId) {
        await this.invalidateVideo(videoId);
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  public async pingSegmentViewed(uuid: string): Promise<void> {
    try {
      await fetch(
        `${SPONSORBLOCK_API_BASE}/viewedVideoSponsorTime?UUID=${encodeURIComponent(uuid)}`,
        { method: 'POST' }
      );
    } catch {
    }
  }

  public async invalidateVideo(videoId: string): Promise<void> {
    const prefix = `${videoId}:`;
    for (const key of this.cache.keys()) {
      if (key.startsWith(prefix)) {
        this.cache.delete(key);
      }
    }
    await this.idb.deleteByPrefix(prefix);
  }

  public pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.cache.entries()) {
      if (entry.expiresAt <= now) {
        this.cache.delete(key);
      }
    }
    void this.idb.pruneExpired();
  }

  public clearCache(): void {
    this.cache.clear();
    void this.idb.clear();
  }

  private async resolveSegments(
    videoId: string,
    categories: SponsorCategory[],
    cacheKey: string
  ): Promise<SponsorSegment[]> {
    const persistentHit = await this.idb.get(cacheKey);
    if (persistentHit !== null) {
      this.setMemoryCache(cacheKey, persistentHit);
      return persistentHit;
    }

    const segments = await this.queryWithPrivacyPrefix(videoId, categories);
    this.setMemoryCache(cacheKey, segments);
    await this.idb.set(cacheKey, segments, this.persistentTtlMs);
    return segments;
  }

  private setMemoryCache(key: string, segments: SponsorSegment[]): void {
    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      expiresAt: Date.now() + this.memoryTtlMs,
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