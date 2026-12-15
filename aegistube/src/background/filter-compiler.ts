import { FilterCompilerStats } from '@/shared/types';

export interface CompiledFilterOutput {
  rules: chrome.declarativeNetRequest.Rule[];
  cosmeticSelectors: string[];
  stats: FilterCompilerStats;
}

const RESOURCE_TYPE_MAP: Record<string, chrome.declarativeNetRequest.ResourceType> = {
  script: 'script' as chrome.declarativeNetRequest.ResourceType,
  xhr: 'xmlhttprequest' as chrome.declarativeNetRequest.ResourceType,
  xmlhttprequest: 'xmlhttprequest' as chrome.declarativeNetRequest.ResourceType,
  image: 'image' as chrome.declarativeNetRequest.ResourceType,
  subdocument: 'sub_frame' as chrome.declarativeNetRequest.ResourceType,
  sub_frame: 'sub_frame' as chrome.declarativeNetRequest.ResourceType,
  stylesheet: 'stylesheet' as chrome.declarativeNetRequest.ResourceType,
  css: 'stylesheet' as chrome.declarativeNetRequest.ResourceType,
  font: 'font' as chrome.declarativeNetRequest.ResourceType,
  media: 'media' as chrome.declarativeNetRequest.ResourceType,
  ping: 'ping' as chrome.declarativeNetRequest.ResourceType,
  websocket: 'websocket' as chrome.declarativeNetRequest.ResourceType,
  object: 'object' as chrome.declarativeNetRequest.ResourceType,
  other: 'other' as chrome.declarativeNetRequest.ResourceType
};

const MAX_DYNAMIC_RULES = 4500;
const ASCII_PATTERN = /^[\x21-\x7E]+$/;

function parseCosmeticLine(line: string): string | null {
  const ytMatch = line.match(/^(?:(?:www\.|m\.)?youtube\.com)?##(.+)$/);
  if (!ytMatch?.[1]) return null;
  const selector = ytMatch[1].trim();
  if (!selector || selector.includes('+js(') || selector.includes(':has-text(')) {
    return null;
  }
  return selector;
}

function parseNetworkRule(
  rawLine: string,
  ruleId: number
): { rule: chrome.declarativeNetRequest.Rule; isAllow: boolean } | null {
  let line = rawLine.trim();
  let isAllow = false;

  if (line.startsWith('@@')) {
    isAllow = true;
    line = line.slice(2);
  }

  let pattern = line;
  let optionsRaw = '';

  const dollarIndex = line.lastIndexOf('$');
  if (dollarIndex > 0) {
    pattern = line.slice(0, dollarIndex);
    optionsRaw = line.slice(dollarIndex + 1);
  }

  if (pattern.startsWith('/') && pattern.endsWith('/') && pattern.length > 2) {
    return null;
  }

  if (pattern.endsWith('|')) {
    pattern = pattern.slice(0, -1);
  }

  if (!pattern || pattern === '*' || !ASCII_PATTERN.test(pattern)) {
    return null;
  }

  const condition: chrome.declarativeNetRequest.RuleCondition = {
    urlFilter: pattern
  };

  let isImportant = false;
  const resourceTypes: chrome.declarativeNetRequest.ResourceType[] = [];
  const excludedResourceTypes: chrome.declarativeNetRequest.ResourceType[] = [];
  const initiatorDomains: string[] = [];
  const excludedInitiatorDomains: string[] = [];

  if (optionsRaw) {
    const tokens = optionsRaw.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    for (const token of tokens) {
      if (token === 'important') {
        isImportant = true;
        continue;
      }
      if (token === 'third-party' || token === '3p') {
        condition.domainType = 'thirdParty' as chrome.declarativeNetRequest.DomainType;
        continue;
      }
      if (token === '~third-party' || token === 'first-party' || token === '1p') {
        condition.domainType = 'firstParty' as chrome.declarativeNetRequest.DomainType;
        continue;
      }
      if (token === 'match-case') {
        condition.isUrlFilterCaseSensitive = true;
        continue;
      }
      if (token.startsWith('domain=')) {
        const domainParts = token.slice(7).split('|').filter(Boolean);
        for (const dom of domainParts) {
          if (dom.startsWith('~')) {
            excludedInitiatorDomains.push(dom.slice(1));
          } else {
            initiatorDomains.push(dom);
          }
        }
        continue;
      }
      if (token.startsWith('~')) {
        const mapped = RESOURCE_TYPE_MAP[token.slice(1)];
        if (mapped) {
          excludedResourceTypes.push(mapped);
        }
        continue;
      }
      const mapped = RESOURCE_TYPE_MAP[token];
      if (mapped) {
        resourceTypes.push(mapped);
      }
    }
  }

  if (initiatorDomains.length > 0) {
    condition.initiatorDomains = initiatorDomains;
  } else {
    condition.initiatorDomains = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
  }

  if (excludedInitiatorDomains.length > 0) {
    condition.excludedInitiatorDomains = excludedInitiatorDomains;
  }
  if (resourceTypes.length > 0) {
    condition.resourceTypes = resourceTypes;
  }
  if (excludedResourceTypes.length > 0) {
    condition.excludedResourceTypes = excludedResourceTypes;
  }

  const priority = isAllow ? (isImportant ? 20 : 10) : isImportant ? 8 : 2;
  const actionType = (isAllow ? 'allow' : 'block') as chrome.declarativeNetRequest.RuleActionType;

  return {
    isAllow,
    rule: {
      id: ruleId,
      priority,
      action: { type: actionType },
      condition
    }
  };
}

export function compileFilterList(
  rawFilterRules: string,
  customBlockedDomains: string[],
  startingRuleId = 1000
): CompiledFilterOutput {
  const rules: chrome.declarativeNetRequest.Rule[] = [];
  const cosmeticSet = new Set<string>();
  const stats: FilterCompilerStats = {
    totalLines: 0,
    networkBlockRules: 0,
    networkAllowRules: 0,
    cosmeticRules: 0,
    skippedLines: 0
  };

  let nextRuleId = startingRuleId;

  const cleanDomains = customBlockedDomains
    .map((d) => d.trim().toLowerCase())
    .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d));

  for (const domain of cleanDomains) {
    if (rules.length >= MAX_DYNAMIC_RULES) break;
    rules.push({
      id: nextRuleId,
      priority: 2,
      action: { type: 'block' as chrome.declarativeNetRequest.RuleActionType },
      condition: {
        urlFilter: `||${domain}^`,
        initiatorDomains: ['youtube.com', 'www.youtube.com', 'm.youtube.com']
      }
    });
    nextRuleId += 1;
    stats.networkBlockRules += 1;
  }

  const lines = rawFilterRules.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    stats.totalLines += 1;

    if (trimmed.startsWith('!') || trimmed.startsWith('[Adblock')) {
      stats.skippedLines += 1;
      continue;
    }

    if (trimmed.includes('##') && !trimmed.includes('#@#')) {
      const selector = parseCosmeticLine(trimmed);
      if (selector) {
        cosmeticSet.add(selector);
        stats.cosmeticRules += 1;
      } else {
        stats.skippedLines += 1;
      }
      continue;
    }

    if (trimmed.includes('#@#') || trimmed.includes('#?#')) {
      stats.skippedLines += 1;
      continue;
    }

    if (rules.length >= MAX_DYNAMIC_RULES) {
      stats.skippedLines += 1;
      continue;
    }

    const parsed = parseNetworkRule(trimmed, nextRuleId);
    if (!parsed) {
      stats.skippedLines += 1;
      continue;
    }

    rules.push(parsed.rule);
    nextRuleId += 1;
    if (parsed.isAllow) {
      stats.networkAllowRules += 1;
    } else {
      stats.networkBlockRules += 1;
    }
  }

  return {
    rules,
    cosmeticSelectors: Array.from(cosmeticSet),
    stats
  };
}