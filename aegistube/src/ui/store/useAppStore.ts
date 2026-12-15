import { create } from 'zustand';
import { DEFAULT_SETTINGS, DEFAULT_STATS } from '@/shared/constants';
import { generateSponsorBlockUserId } from '@/shared/crypto';
import { getSettings, getStats, saveSettings, subscribeStorage } from '@/shared/storage';
import {
  ChannelProfile,
  ExtensionSettings,
  FilterCompilerStats,
  FilterSubscription,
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
  toggleChannelWhitelist: (channelId: string, channelName: string) => Promise<void>;
  updateChannelProfile: (profile: ChannelProfile) => Promise<void>;
  removeChannelProfile: (channelId: string) => Promise<void>;
  regenerateSponsorUserId: () => Promise<string>;
  compileFilterRules: (
    rawFilterRules: string,
    customBlockedDomains: string[]
  ) => Promise<FilterCompilerStats>;
  addSubscription: (name: string, url: string) => Promise<void>;
  toggleSubscription: (id: string) => Promise<void>;
  removeSubscription: (id: string) => Promise<void>;
  refreshSubscriptions: () => Promise<FilterSubscription[]>;
  pushE2eeSync: () => Promise<number>;
  pullE2eeSync: () => Promise<number>;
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

    if (!settings.sponsorBlockUserId || settings.sponsorBlockUserId.length < 30) {
      try {
        const idRes = (await chrome.runtime.sendMessage({
          type: 'ENSURE_SPONSOR_USER_ID'
        })) as RuntimeResponse<string>;
        if (idRes?.ok && idRes.data) {
          settings.sponsorBlockUserId = idRes.data;
        }
      } catch {
      }
    }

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

  toggleChannelWhitelist: async (channelId, channelName) => {
    await get().updateSettings((draft) => {
      const existing = draft.whitelistedChannels[channelId];
      if (existing) {
        existing.whitelisted = !existing.whitelisted;
        existing.channelName = channelName || existing.channelName;
      } else {
        draft.whitelistedChannels[channelId] = {
          channelId,
          channelName: channelName || channelId,
          whitelisted: true,
          disableSponsorBlock: true
        };
      }
      return draft;
    });
  },

  updateChannelProfile: async (profile) => {
    await get().updateSettings((draft) => {
      draft.whitelistedChannels[profile.channelId] = profile;
      return draft;
    });
  },

  removeChannelProfile: async (channelId) => {
    await get().updateSettings((draft) => {
      delete draft.whitelistedChannels[channelId];
      return draft;
    });
  },

  regenerateSponsorUserId: async () => {
    const newId = generateSponsorBlockUserId();
    await get().updateSettings((draft) => {
      draft.sponsorBlockUserId = newId;
      return draft;
    });
    return newId;
  },

  compileFilterRules: async (rawFilterRules, customBlockedDomains) => {
    const res = (await chrome.runtime.sendMessage({
      type: 'COMPILE_FILTER_LIST',
      rawFilterRules,
      customBlockedDomains
    })) as RuntimeResponse<FilterCompilerStats>;

    if (!res?.ok) {
      throw new Error(res?.error || 'Filter compilation failed');
    }
    return res.data;
  },

  addSubscription: async (name, url) => {
    const id = `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await get().updateSettings((draft) => {
      draft.network.subscriptions.push({
        id,
        name: name.trim() || url,
        url: url.trim(),
        enabled: true,
        lastUpdatedAt: 0,
        ruleCount: 0
      });
      return draft;
    });
  },

  toggleSubscription: async (id) => {
    await get().updateSettings((draft) => {
      const target = draft.network.subscriptions.find((s) => s.id === id);
      if (target) {
        target.enabled = !target.enabled;
      }
      return draft;
    });
  },

  removeSubscription: async (id) => {
    await get().updateSettings((draft) => {
      draft.network.subscriptions = draft.network.subscriptions.filter((s) => s.id !== id);
      return draft;
    });
  },

  refreshSubscriptions: async () => {
    const res = (await chrome.runtime.sendMessage({
      type: 'REFRESH_SUBSCRIPTIONS'
    })) as RuntimeResponse<FilterSubscription[]>;

    if (!res?.ok) {
      throw new Error(res?.error || 'Subscription refresh failed');
    }

    const updated = await getSettings();
    set({ settings: updated });
    return res.data;
  },

  pushE2eeSync: async () => {
    const res = (await chrome.runtime.sendMessage({
      type: 'PUSH_E2EE_SYNC'
    })) as RuntimeResponse<number>;

    if (!res?.ok) {
      throw new Error(res?.error || 'Encrypted sync push failed');
    }

    const updated = await getSettings();
    set({ settings: updated });
    return res.data;
  },

  pullE2eeSync: async () => {
    const res = (await chrome.runtime.sendMessage({
      type: 'PULL_E2EE_SYNC'
    })) as RuntimeResponse<number>;

    if (!res?.ok) {
      throw new Error(res?.error || 'Encrypted sync pull failed');
    }

    const [updatedSettings, updatedStats] = await Promise.all([getSettings(), getStats()]);
    set({ settings: updatedSettings, stats: updatedStats });
    return res.data;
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