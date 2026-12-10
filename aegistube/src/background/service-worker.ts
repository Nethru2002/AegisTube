import { getSettings, subscribeStorage } from '@/shared/storage';
import { RuntimeMessage, RuntimeResponse, TabSessionState } from '@/shared/types';
import { RulesetManager } from './ruleset-manager';
import { SponsorBlockClient } from './sponsorblock-client';
import { TelemetryEngine } from './telemetry-engine';

const sponsorClient = new SponsorBlockClient();
const telemetry = new TelemetryEngine();
const rulesetManager = new RulesetManager();
const tabSessions = new Map<number, TabSessionState>();

const CACHE_ALARM = 'aegistube_prune_cache';

async function syncRulesFromStorage(): Promise<void> {
  const settings = await getSettings();
  await rulesetManager.sync(settings.enabled, settings.network);
}

async function updateTabBadge(tabId: number): Promise<void> {
  const session = tabSessions.get(tabId);
  const total = session ? session.adsBlockedInSession + session.sponsorsSkippedInSession : 0;
  await chrome.action.setBadgeBackgroundColor({ color: '#0ea5e9', tabId });
  await chrome.action.setBadgeText({ text: total > 0 ? String(total) : '', tabId });
}

chrome.runtime.onInstalled.addListener(() => {
  void syncRulesFromStorage();
  chrome.alarms.create(CACHE_ALARM, { periodInMinutes: 10 });
});

chrome.runtime.onStartup.addListener(() => {
  void syncRulesFromStorage();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CACHE_ALARM) {
    sponsorClient.pruneExpired();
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
            const existing = tabSessions.get(tabId) ?? {
              tabId,
              videoId: message.videoId,
              activeSegments: [],
              adsBlockedInSession: 0,
              sponsorsSkippedInSession: 0
            };
            existing.videoId = message.videoId;
            existing.activeSegments = segments;
            tabSessions.set(tabId, existing);
          }
          return { ok: true, data: segments };
        }

        case 'RECORD_AD_BLOCKED': {
          const stats = await telemetry.recordAdBlocked(message.count, message.estimatedSeconds);
          if (tabId !== undefined) {
            const session = tabSessions.get(tabId);
            if (session) {
              session.adsBlockedInSession += message.count;
              await updateTabBadge(tabId);
            }
          }
          return { ok: true, data: stats };
        }

        case 'RECORD_SPONSOR_SKIPPED': {
          const stats = await telemetry.recordSponsorSkipped(
            message.category,
            message.secondsSaved
          );
          if (tabId !== undefined) {
            const session = tabSessions.get(tabId);
            if (session) {
              session.sponsorsSkippedInSession += 1;
              await updateTabBadge(tabId);
            }
          }
          return { ok: true, data: stats };
        }

        case 'UPDATE_TAB_STATE': {
          if (tabId !== undefined) {
            const current = tabSessions.get(tabId);
            tabSessions.set(tabId, {
              tabId,
              videoId: message.videoId,
              activeSegments: current?.videoId === message.videoId ? current.activeSegments : [],
              adsBlockedInSession:
                current?.videoId === message.videoId ? current.adsBlockedInSession : 0,
              sponsorsSkippedInSession:
                current?.videoId === message.videoId ? current.sponsorsSkippedInSession : 0
            });
            await updateTabBadge(tabId);
          }
          return { ok: true, data: null };
        }

        case 'SYNC_NETWORK_RULES': {
          const settings = await getSettings();
          await rulesetManager.sync(settings.enabled, message.settings);
          return { ok: true, data: null };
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