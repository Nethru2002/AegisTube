import { create } from 'zustand';
import { DEFAULT_SETTINGS, DEFAULT_STATS } from '@/shared/constants';
import { getSettings, getStats, saveSettings, subscribeStorage } from '@/shared/storage';
import {
  ExtensionSettings,
  RuntimeResponse,
  SponsorCategory,
  TabSessionState,
  TelemetryStats
} from '@/shared/types';

interface AppState {
  settings: ExtensionSettings;
  stats: TelemetryStats;
  tabSession: TabSessionState | null;
  initialized: boolean;
  init: () => Promise<() => void>;
  updateSettings: (updater: (draft: ExtensionSettings) => ExtensionSettings) => Promise<void>;
  toggleCategory: (category: SponsorCategory) => Promise<void>;
  resetStats: () => Promise<void>;
  clearCache: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  stats: DEFAULT_STATS,
  tabSession: null,
  initialized: false,

  init: async () => {
    const [settings, stats] = await Promise.all([getSettings(), getStats()]);

    let tabSession: TabSessionState | null = null;
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTab?.id !== undefined) {
        const res = (await chrome.runtime.sendMessage({
          type: 'GET_TAB_STATE',
          tabId: activeTab.id
        })) as RuntimeResponse<TabSessionState | null>;
        if (res?.ok) {
          tabSession = res.data;
        }
      }
    } catch {
    }

    set({ settings, stats, tabSession, initialized: true });

    return subscribeStorage(
      (nextSettings) => set({ settings: nextSettings }),
      (nextStats) => set({ stats: nextStats })
    );
  },

  updateSettings: async (updater) => {
    const next = updater(structuredClone(get().settings));
    set({ settings: next });
    await saveSettings(next);
  },

  toggleCategory: async (category) => {
    await get().updateSettings((draft) => {
      draft.enabledCategories[category] = !draft.enabledCategories[category];
      return draft;
    });
  },

  resetStats: async () => {
    const res = (await chrome.runtime.sendMessage({
      type: 'RESET_STATS'
    })) as RuntimeResponse<TelemetryStats>;
    if (res?.ok) {
      set({ stats: res.data });
    }
  },

  clearCache: async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' });
  }
}));