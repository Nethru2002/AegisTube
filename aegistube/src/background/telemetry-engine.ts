import { DEFAULT_STATS } from '@/shared/constants';
import { getStats, saveStats } from '@/shared/storage';
import { SponsorCategory, TelemetryStats } from '@/shared/types';
import { getTodayKey } from '@/shared/youtube';

export class TelemetryEngine {
  private writeQueue: Promise<void> = Promise.resolve();

  public recordAdBlocked(count: number, estimatedSeconds: number): Promise<TelemetryStats> {
    return this.enqueueUpdate((stats) => {
      const safeCount = Math.max(1, count);
      const safeSeconds = Math.max(0, estimatedSeconds);
      stats.totalAdsBlocked += safeCount;
      stats.totalSecondsSaved += safeSeconds;

      const today = this.ensureTodayEntry(stats);
      today.adsBlocked += safeCount;
      today.secondsSaved += safeSeconds;
    });
  }

  public recordSponsorSkipped(
    category: SponsorCategory,
    secondsSaved: number
  ): Promise<TelemetryStats> {
    return this.enqueueUpdate((stats) => {
      const safeSeconds = Math.max(0, secondsSaved);
      stats.totalSponsorsSkipped += 1;
      stats.totalSecondsSaved += safeSeconds;
      stats.categoryCounts[category] = (stats.categoryCounts[category] ?? 0) + 1;

      const today = this.ensureTodayEntry(stats);
      today.sponsorsSkipped += 1;
      today.secondsSaved += safeSeconds;
    });
  }

  public reset(): Promise<TelemetryStats> {
    return this.enqueueUpdate((stats) => {
      Object.assign(stats, structuredClone(DEFAULT_STATS));
    });
  }

  private ensureTodayEntry(stats: TelemetryStats) {
    const todayKey = getTodayKey();
    let entry = stats.dailyHistory.find((item) => item.date === todayKey);
    if (!entry) {
      entry = {
        date: todayKey,
        adsBlocked: 0,
        sponsorsSkipped: 0,
        secondsSaved: 0
      };
      stats.dailyHistory.push(entry);
      if (stats.dailyHistory.length > 30) {
        stats.dailyHistory = stats.dailyHistory.slice(-30);
      }
    }
    return entry;
  }

  private enqueueUpdate(mutator: (stats: TelemetryStats) => void): Promise<TelemetryStats> {
    let updatedSnapshot: TelemetryStats = structuredClone(DEFAULT_STATS);
    this.writeQueue = this.writeQueue.then(async () => {
      const current = await getStats();
      mutator(current);
      await saveStats(current);
      updatedSnapshot = current;
    });
    return this.writeQueue.then(() => updatedSnapshot);
  }
}