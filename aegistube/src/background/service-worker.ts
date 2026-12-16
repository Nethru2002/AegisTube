import { generateSponsorBlockUserId } from '@/shared/crypto';
import { getSettings, saveSettings, subscribeStorage } from '@/shared/storage';
import {
  ChannelProfile,
  RuntimeMessage,
  RuntimeResponse,
  TabSessionState
} from '@/shared/types';
import { compileFilterList } from './filter-compiler';
import { RulesetManager } from './ruleset-manager';
import { SponsorBlockClient } from './sponsorblock-client';
import { SubscriptionManager } from './subscription-manager';
import { SyncClient } from './sync-client';
import { TelemetryEngine } from './telemetry-engine';

const sponsorClient = new SponsorBlockClient();
const telemetry = new TelemetryEngine();
const rulesetManager = new RulesetManager();
const subscriptionManager = new SubscriptionManager();
const syncClient = new SyncClient();
const tabSessions = new Map<number, TabSessionState>();

const CACHE_ALARM = 'aegistube_prune_cache';
const SYNC_ALARM = 'aegistube_auto_sync';
const SUBSCRIPTION_ALARM = 'aegistube_refresh_subscriptions';
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

async function ensureSponsorUserId(): Promise<string> {
  const settings = await getSettings();
  if (settings.sponsorBlockUserId && settings.sponsorBlockUserId.length >= 30) {
    return settings.sponsorBlockUserId;
  }
  const newUserId = generateSponsorBlockUserId();
  settings.sponsorBlockUserId = newUserId;
  await saveSettings(settings);
  return newUserId;
}

async function syncRulesFromStorage(): Promise<void> {
  const settings = await getSettings();
  await rulesetManager.sync(settings.enabled, settings.network);
}

async function refreshStaleSubscriptions(): Promise<void> {
  const settings = await getSettings();
  const now = Date.now();
  const hasStale = settings.network.subscriptions.some(
    (s) => s.enabled && now - s.lastUpdatedAt > TWELVE_HOURS_MS
  );
  if (hasStale) {
    await subscriptionManager.refreshAll();
    await syncRulesFromStorage();
  }
}

function getOrCreateSession(tabId: number): TabSessionState {
  const existing = tabSessions.get(tabId);
  if (existing) return existing;
  const created: TabSessionState = {
    tabId,
    videoId: null,
    channelId: null,
    channelName: null,
    activeSegments: [],
    adsBlockedInSession: 0,
    sponsorsSkippedInSession: 0
  };
  tabSessions.set(tabId, created);
  return created;
}

async function updateTabBadge(tabId: number): Promise<void> {
  const session = tabSessions.get(tabId);
  const total = session ? session.adsBlockedInSession + session.sponsorsSkippedInSession : 0;
  await chrome.action.setBadgeBackgroundColor({ color: '#0ea5e9', tabId });
  await chrome.action.setBadgeText({ text: total > 0 ? String(total) : '', tabId });
}

if (typeof chrome.declarativeNetRequest === 'undefined') {
  void syncRulesFromStorage();
}

chrome.runtime.onInstalled.addListener(() => {
  void syncRulesFromStorage();
  void ensureSponsorUserId();
  chrome.alarms.create(CACHE_ALARM, { periodInMinutes: 10 });
  chrome.alarms.create(SYNC_ALARM, { periodInMinutes: 30 });
  chrome.alarms.create(SUBSCRIPTION_ALARM, { periodInMinutes: 720 });
});

chrome.runtime.onStartup.addListener(() => {
  void syncRulesFromStorage();
  void ensureSponsorUserId();
  void refreshStaleSubscriptions();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CACHE_ALARM) {
    sponsorClient.pruneExpired();
  } else if (alarm.name === SYNC_ALARM) {
    void getSettings().then((settings) => {
      if (settings.sync.enabled && settings.sync.syncId && settings.sync.passphrase.length >= 8) {
        return syncClient.pushProfile().catch(() => {});
      }
      return undefined;
    });
  } else if (alarm.name === SUBSCRIPTION_ALARM) {
    void subscriptionManager.refreshAll().then(() => syncRulesFromStorage());
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  tabSessions.delete(tabId);
});

subscribeStorage((settings) => {
  void rulesetManager.sync(settings.enabled, settings.network);
});

chrome.runtime.onMessage.addListener(
  (
    message: RuntimeMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: RuntimeResponse) => void
  ) => {
    const tabId = sender.tab?.id;

    const handle = async (): Promise<RuntimeResponse> => {
      switch (message.type) {
        case 'GET_SPONSOR_SEGMENTS': {
          const segments = await sponsorClient.fetchSegments(message.videoId, message.categories);
          if (tabId !== undefined) {
            const session = getOrCreateSession(tabId);
            session.videoId = message.videoId;
            session.activeSegments = segments;
          }
          return { ok: true, data: segments };
        }

        case 'ENSURE_SPONSOR_USER_ID': {
          const userId = await ensureSponsorUserId();
          return { ok: true, data: userId };
        }

        case 'SUBMIT_SPONSOR_SEGMENT': {
          const userId = await ensureSponsorUserId();
          const created = await sponsorClient.submitSegment(message.payload, userId);
          return { ok: true, data: created };
        }

        case 'VOTE_SPONSOR_SEGMENT': {
          const userId = await ensureSponsorUserId();
          await sponsorClient.voteSegment(
            message.uuid,
            message.voteType,
            userId,
            message.videoId
          );
          return { ok: true, data: null };
        }

        case 'PING_SPONSOR_VIEW': {
          await sponsorClient.pingSegmentViewed(message.uuid);
          return { ok: true, data: null };
        }

        case 'RECORD_AD_BLOCKED': {
          const stats = await telemetry.recordAdBlocked(message.count, message.estimatedSeconds);
          if (tabId !== undefined) {
            const session = getOrCreateSession(tabId);
            session.adsBlockedInSession += message.count;
            await updateTabBadge(tabId);
          }
          return { ok: true, data: stats };
        }

        case 'RECORD_SPONSOR_SKIPPED': {
          const stats = await telemetry.recordSponsorSkipped(
            message.category,
            message.secondsSaved
          );
          if (tabId !== undefined) {
            const session = getOrCreateSession(tabId);
            session.sponsorsSkippedInSession += 1;
            await updateTabBadge(tabId);
          }
          return { ok: true, data: stats };
        }

        case 'UPDATE_TAB_STATE': {
          if (tabId !== undefined) {
            const current = tabSessions.get(tabId);
            const sameVideo = current?.videoId === message.videoId;
            tabSessions.set(tabId, {
              tabId,
              videoId: message.videoId,
              channelId: sameVideo ? (current?.channelId ?? null) : null,
              channelName: sameVideo ? (current?.channelName ?? null) : null,
              activeSegments: sameVideo ? (current?.activeSegments ?? []) : [],
              adsBlockedInSession: sameVideo ? (current?.adsBlockedInSession ?? 0) : 0,
              sponsorsSkippedInSession: sameVideo ? (current?.sponsorsSkippedInSession ?? 0) : 0
            });
            await updateTabBadge(tabId);
          }
          return { ok: true, data: null };
        }

        case 'UPDATE_CHANNEL_CONTEXT': {
          if (tabId !== undefined) {
            const session = getOrCreateSession(tabId);
            session.channelId = message.channelId;
            session.channelName = message.channelName;
          }
          return { ok: true, data: null };
        }

        case 'TOGGLE_CHANNEL_WHITELIST': {
          const settings = await getSettings();
          const existing = settings.whitelistedChannels[message.channelId];
          if (existing) {
            existing.whitelisted = !existing.whitelisted;
            existing.channelName = message.channelName || existing.channelName;
          } else {
            settings.whitelistedChannels[message.channelId] = {
              channelId: message.channelId,
              channelName: message.channelName,
              whitelisted: true,
              disableSponsorBlock: true
            };
          }
          await saveSettings(settings);
          return { ok: true, data: settings.whitelistedChannels[message.channelId] };
        }

        case 'UPDATE_CHANNEL_PROFILE': {
          const settings = await getSettings();
          const profile: ChannelProfile = message.profile;
          if (!profile.whitelisted && !profile.disableSponsorBlock && !profile.playbackRateOverride) {
            delete settings.whitelistedChannels[profile.channelId];
          } else {
            settings.whitelistedChannels[profile.channelId] = profile;
          }
          await saveSettings(settings);
          return { ok: true, data: settings.whitelistedChannels };
        }

        case 'SYNC_NETWORK_RULES': {
          const settings = await getSettings();
          const stats = await rulesetManager.sync(settings.enabled, message.settings);
          return { ok: true, data: stats };
        }

        case 'COMPILE_FILTER_LIST': {
          const compiled = compileFilterList(
            message.rawFilterRules,
            message.customBlockedDomains
          );
          return { ok: true, data: compiled.stats };
        }

        case 'REFRESH_SUBSCRIPTIONS': {
          const updated = await subscriptionManager.refreshAll();
          await syncRulesFromStorage();
          return { ok: true, data: updated };
        }

        case 'GET_CONTENT_FILTER_BUNDLE': {
          const settings = await getSettings();
          const bundle = await rulesetManager.getContentFilterBundle(settings.network);
          return { ok: true, data: bundle };
        }

        case 'PUSH_E2EE_SYNC': {
          const syncedAt = await syncClient.pushProfile();
          return { ok: true, data: syncedAt };
        }

        case 'PULL_E2EE_SYNC': {
          const syncedAt = await syncClient.pullProfile();
          return { ok: true, data: syncedAt };
        }

        case 'GET_TAB_STATE': {
          return { ok: true, data: tabSessions.get(message.tabId) ?? null };
        }

        case 'RESET_STATS': {
          const stats = await telemetry.reset();
          return { ok: true, data: stats };
        }

        case 'CLEAR_CACHE': {
          sponsorClient.clearCache();
          return { ok: true, data: null };
        }
      }
    };

    handle()
      .then(sendResponse)
      .catch((error: unknown) => {
        const messageText = error instanceof Error ? error.message : 'Unknown error';
        sendResponse({ ok: false, error: messageText });
      });

    return true;
  }
);