import { ContentFilterBundle, FilterCompilerStats, NetworkSettings } from '@/shared/types';
import { compileFilterList } from './filter-compiler';
import { SubscriptionManager } from './subscription-manager';

const CORE_RULESET_ID = 'aegistube_core_rules';
const DYNAMIC_RULE_ID_OFFSET = 1000;

const MV2_CORE_PATTERNS = [
  '||doubleclick.net^',
  '||googlesyndication.com^',
  '||googleadservices.com^',
  '||youtube.com/api/stats/ads*',
  '||youtube.com/pagead/*',
  '||youtube.com/ptracking*',
  '||youtube.com/get_midroll_info*',
  '||youtube.com/youtubei/v1/log_event*',
  '||youtube.com/api/stats/qoe*adformat=',
  '||googlevideo.com/initplayback?*oad='
] as const;

function extractHostname(rawUrl: string | undefined): string {
  if (!rawUrl) return '';
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function hostMatches(hostname: string, target: string): boolean {
  return hostname === target || hostname.endsWith(`.${target}`);
}

export function urlFilterMatches(url: string, urlFilter: string, caseSensitive = false): boolean {
  const targetUrl = caseSensitive ? url : url.toLowerCase();
  let pattern = caseSensitive ? urlFilter : urlFilter.toLowerCase();

  let prefixAnchor = '';
  if (pattern.startsWith('||')) {
    prefixAnchor = 'domain';
    pattern = pattern.slice(2);
  } else if (pattern.startsWith('|')) {
    prefixAnchor = 'start';
    pattern = pattern.slice(1);
  }

  const escaped = pattern
    .replace(/[.+?${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\^/g, '(?:[/?#&:]|$)');

  if (prefixAnchor === 'domain') {
    const regex = new RegExp(`^https?:\\/\\/(?:[^\\/]+\\.)?${escaped}`);
    return regex.test(targetUrl);
  }
  if (prefixAnchor === 'start') {
    const regex = new RegExp(`^${escaped}`);
    return regex.test(targetUrl);
  }
  return new RegExp(escaped).test(targetUrl);
}

export function evaluateMv2WebRequest(
  url: string,
  resourceType: string,
  initiatorUrl: string | undefined,
  rules: chrome.declarativeNetRequest.Rule[]
): boolean {
  const initiatorHost = extractHostname(initiatorUrl);
  const targetHost = extractHostname(url);
  let bestPriority = -1;
  let shouldBlock = false;

  for (const rule of rules) {
    const cond = rule.condition;
    if (!cond.urlFilter) continue;

    if (cond.resourceTypes && !cond.resourceTypes.includes(resourceType as chrome.declarativeNetRequest.ResourceType)) {
      continue;
    }
    if (
      cond.excludedResourceTypes &&
      cond.excludedResourceTypes.includes(resourceType as chrome.declarativeNetRequest.ResourceType)
    ) {
      continue;
    }

    if (cond.initiatorDomains && cond.initiatorDomains.length > 0) {
      if (!initiatorHost || !cond.initiatorDomains.some((d) => hostMatches(initiatorHost, d))) {
        continue;
      }
    }
    if (
      cond.excludedInitiatorDomains &&
      initiatorHost &&
      cond.excludedInitiatorDomains.some((d) => hostMatches(initiatorHost, d))
    ) {
      continue;
    }

    if (cond.domainType === 'thirdParty' && initiatorHost && targetHost) {
      if (hostMatches(targetHost, initiatorHost) || hostMatches(initiatorHost, targetHost)) {
        continue;
      }
    }
    if (cond.domainType === 'firstParty' && initiatorHost && targetHost) {
      if (!hostMatches(targetHost, initiatorHost) && !hostMatches(initiatorHost, targetHost)) {
        continue;
      }
    }

    if (!urlFilterMatches(url, cond.urlFilter, cond.isUrlFilterCaseSensitive)) {
      continue;
    }

    const priority = rule.priority ?? 1;
    if (priority >= bestPriority) {
      bestPriority = priority;
      shouldBlock = rule.action.type === 'block';
    }
  }

  return shouldBlock;
}

export class RulesetManager {
  private readonly subscriptions = new SubscriptionManager();
  private mv2ActiveRules: chrome.declarativeNetRequest.Rule[] = [];
  private mv2Enabled = false;
  private mv2ListenerAttached = false;

  public async compileCombined(network: NetworkSettings) {
    const subText = await this.subscriptions.getCombinedSubscriptionText(
      network.subscriptions ?? []
    );
    const mergedRaw = [network.rawFilterRules, subText].filter(Boolean).join('\n');
    return compileFilterList(mergedRaw, network.customBlockedDomains, DYNAMIC_RULE_ID_OFFSET);
  }

  public async getContentFilterBundle(network: NetworkSettings): Promise<ContentFilterBundle> {
    const compiled = await this.compileCombined(network);
    return {
      cosmeticSelectors: compiled.cosmeticSelectors,
      cosmeticExceptions: compiled.cosmeticExceptions,
      proceduralRules: compiled.proceduralRules,
      scriptlets: compiled.scriptlets
    };
  }

  public async sync(
    enabledGlobally: boolean,
    network: NetworkSettings
  ): Promise<FilterCompilerStats> {
    const compiled = await this.compileCombined(network);

    if (typeof chrome.declarativeNetRequest !== 'undefined') {
      const enableCore = enabledGlobally && network.coreRulesetEnabled;

      await chrome.declarativeNetRequest.updateEnabledRulesets({
        enableRulesetIds: enableCore ? [CORE_RULESET_ID] : [],
        disableRulesetIds: enableCore ? [] : [CORE_RULESET_ID]
      });

      const existingDynamic = await chrome.declarativeNetRequest.getDynamicRules();
      const removeRuleIds = existingDynamic.map((rule) => rule.id);

      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds,
        addRules: enabledGlobally ? compiled.rules : []
      });

      return compiled.stats;
    }

    this.syncMv2WebRequest(enabledGlobally, network, compiled.rules);
    return compiled.stats;
  }

  private syncMv2WebRequest(
    enabledGlobally: boolean,
    network: NetworkSettings,
    dynamicRules: chrome.declarativeNetRequest.Rule[]
  ): void {
    this.mv2Enabled = enabledGlobally;

    const coreRules: chrome.declarativeNetRequest.Rule[] = network.coreRulesetEnabled
      ? MV2_CORE_PATTERNS.map((pattern, idx) => ({
          id: idx + 1,
          priority: 1,
          action: { type: 'block' as chrome.declarativeNetRequest.RuleActionType },
          condition: {
            urlFilter: pattern,
            initiatorDomains: ['youtube.com', 'www.youtube.com', 'm.youtube.com']
          }
        }))
      : [];

    this.mv2ActiveRules = [...coreRules, ...dynamicRules];

    if (this.mv2ListenerAttached || typeof chrome.webRequest === 'undefined') {
      return;
    }

    this.mv2ListenerAttached = true;
    chrome.webRequest.onBeforeRequest.addListener(
      (details) => {
        if (!this.mv2Enabled || this.mv2ActiveRules.length === 0) {
          return {};
        }
        const extended = details as chrome.webRequest.OnBeforeRequestDetails & {
          documentUrl?: string;
          originUrl?: string;
        };
        const initiator = details.initiator ?? extended.originUrl ?? extended.documentUrl;
        const block = evaluateMv2WebRequest(
          details.url,
          details.type,
          initiator,
          this.mv2ActiveRules
        );
        return block ? { cancel: true } : {};
      },
      { urls: ['<all_urls>'] },
      ['blocking']
    );
  }
}