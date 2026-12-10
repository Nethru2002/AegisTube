import { describe, expect, it, vi, beforeEach } from 'vitest';
import { TelemetryEngine } from '@/background/telemetry-engine';
import * as storage from '@/shared/storage';

describe('TelemetryEngine Atomic Queue', () => {
  let engine: TelemetryEngine;

  beforeEach(() => {
    engine = new TelemetryEngine();
    vi.restoreAllMocks();
  });

  it('accumulates ad block counts and time saved atomically', async () => {
    vi.spyOn(storage, 'getStats').mockResolvedValue({
      totalAdsBlocked: 2,
      totalSponsorsSkipped: 0,
      totalSecondsSaved: 30,
      categoryCounts: {
        sponsor: 0,
        selfpromo: 0,
        interaction: 0,
        intro: 0,
        outro: 0,
        preview: 0,
        music_offtopic: 0,
        filler: 0
      },
      dailyHistory: []
    });

    const saveSpy = vi.spyOn(storage, 'saveStats').mockResolvedValue(undefined);

    const updated = await engine.recordAdBlocked(3, 45);

    expect(updated.totalAdsBlocked).toBe(5);
    expect(updated.totalSecondsSaved).toBe(75);
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });
});