import { DEFAULT_SETTINGS, DEFAULT_STATS, STORAGE_KEYS } from './constants';
import { ExtensionSettings, TelemetryStats } from './types';

function normalizeEqBands(
  rawBands: unknown
): [number, number, number, number, number] {
  if (Array.isArray(rawBands) && rawBands.length === 5) {
    return [
      Number(rawBands[0]) || 0,
      Number(rawBands[1]) || 0,
      Number(rawBands[2]) || 0,
      Number(rawBands[3]) || 0,
      Number(rawBands[4]) || 0
    ];
  }
  return [0, 0, 0, 0, 0];
}

function mergeSettings(raw: Partial<ExtensionSettings> | undefined): ExtensionSettings {
  if (!raw) return structuredClone(DEFAULT_SETTINGS);
  const mergedAudio = {
    ...DEFAULT_SETTINGS.audio,
    ...(raw.audio ?? {})
  };
  mergedAudio.eqBands = normalizeEqBands(mergedAudio.eqBands);

  const mergedNetwork = {
    ...DEFAULT_SETTINGS.network,
    ...(raw.network ?? {})
  };
  if (!Array.isArray(mergedNetwork.subscriptions)) {
    mergedNetwork.subscriptions = [];
  }

  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    whitelistedChannels: {
      ...(raw.whitelistedChannels ?? {})
    },
    enabledCategories: {
      ...DEFAULT_SETTINGS.enabledCategories,
      ...(raw.enabledCategories ?? {})
    },
    distraction: {
      ...DEFAULT_SETTINGS.distraction,
      ...(raw.distraction ?? {})
    },
    audio: mergedAudio,
    media: {
      ...DEFAULT_SETTINGS.media,
      ...(raw.media ?? {})
    },
    network: mergedNetwork,
    fallback: {
      ...DEFAULT_SETTINGS.fallback,
      ...(raw.fallback ?? {})
    },
    sync: {
      ...DEFAULT_SETTINGS.sync,
      ...(raw.sync ?? {})
    }
  };
}

function mergeStats(raw: Partial<TelemetryStats> | undefined): TelemetryStats {
  if (!raw) return structuredClone(DEFAULT_STATS);
  return {
    ...DEFAULT_STATS,
    ...raw,
    categoryCounts: {
      ...DEFAULT_STATS.categoryCounts,
      ...(raw.categoryCounts ?? {})
    },
    dailyHistory: Array.isArray(raw.dailyHistory) ? raw.dailyHistory : []
  };
}

export async function getSettings(): Promise<ExtensionSettings> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return mergeSettings(result[STORAGE_KEYS.SETTINGS] as Partial<ExtensionSettings> | undefined);
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: settings });
}

export async function getStats(): Promise<TelemetryStats> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.STATS);
  return mergeStats(result[STORAGE_KEYS.STATS] as Partial<TelemetryStats> | undefined);
}

export async function saveStats(stats: TelemetryStats): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.STATS]: stats });
}

export function subscribeStorage(
  onSettingsChange?: (settings: ExtensionSettings) => void,
  onStatsChange?: (stats: TelemetryStats) => void
): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ) => {
    if (areaName !== 'local') return;
    if (changes[STORAGE_KEYS.SETTINGS] && onSettingsChange) {
      onSettingsChange(
        mergeSettings(changes[STORAGE_KEYS.SETTINGS].newValue as Partial<ExtensionSettings>)
      );
    }
    if (changes[STORAGE_KEYS.STATS] && onStatsChange) {
      onStatsChange(
        mergeStats(changes[STORAGE_KEYS.STATS].newValue as Partial<TelemetryStats>)
      );
    }
  };

  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}