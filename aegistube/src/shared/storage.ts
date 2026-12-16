import { DEFAULT_SETTINGS, DEFAULT_STATS, STORAGE_KEYS } from './constants';
import { ExtensionSettings, TelemetryStats } from './types';

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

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

export function mergeSettings(
  raw: Partial<ExtensionSettings> | undefined
): ExtensionSettings {
  if (!isPlainObject(raw)) {
    return structuredClone(DEFAULT_SETTINGS);
  }

  const rawAudio: Record<string, unknown> = isPlainObject(raw.audio) ? raw.audio : {};
  const mergedAudio: ExtensionSettings['audio'] = {
    ...DEFAULT_SETTINGS.audio,
    ...(rawAudio as Partial<ExtensionSettings['audio']>),
    eqBands: normalizeEqBands(rawAudio.eqBands)
  };

  const rawNetwork: Record<string, unknown> = isPlainObject(raw.network) ? raw.network : {};
  const mergedNetwork: ExtensionSettings['network'] = {
    ...DEFAULT_SETTINGS.network,
    ...(rawNetwork as Partial<ExtensionSettings['network']>),
    customBlockedDomains: Array.isArray(rawNetwork.customBlockedDomains)
      ? rawNetwork.customBlockedDomains.filter((d: unknown): d is string => typeof d === 'string')
      : [],
    subscriptions: Array.isArray(rawNetwork.subscriptions)
      ? (rawNetwork.subscriptions as ExtensionSettings['network']['subscriptions'])
      : []
  };

  return {
    ...DEFAULT_SETTINGS,
    ...raw,
    whitelistedChannels: isPlainObject(raw.whitelistedChannels)
      ? (raw.whitelistedChannels as ExtensionSettings['whitelistedChannels'])
      : {},
    enabledCategories: {
      ...DEFAULT_SETTINGS.enabledCategories,
      ...(isPlainObject(raw.enabledCategories) ? raw.enabledCategories : {})
    },
    distraction: {
      ...DEFAULT_SETTINGS.distraction,
      ...(isPlainObject(raw.distraction) ? raw.distraction : {})
    },
    audio: mergedAudio,
    media: {
      ...DEFAULT_SETTINGS.media,
      ...(isPlainObject(raw.media) ? raw.media : {})
    },
    network: mergedNetwork,
    fallback: {
      ...DEFAULT_SETTINGS.fallback,
      ...(isPlainObject(raw.fallback) ? raw.fallback : {})
    },
    sync: {
      ...DEFAULT_SETTINGS.sync,
      ...(isPlainObject(raw.sync) ? raw.sync : {})
    }
  };
}

export function mergeStats(raw: Partial<TelemetryStats> | undefined): TelemetryStats {
  if (!isPlainObject(raw)) return structuredClone(DEFAULT_STATS);
  return {
    ...DEFAULT_STATS,
    ...raw,
    categoryCounts: {
      ...DEFAULT_STATS.categoryCounts,
      ...(isPlainObject(raw.categoryCounts) ? raw.categoryCounts : {})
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