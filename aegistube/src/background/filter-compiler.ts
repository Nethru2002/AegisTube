import {
  FilterCompilerStats,
  ProceduralRule,
  ScriptletRule
} from '@/shared/types';

export interface CompiledFilterOutput {
  rules: chrome.declarativeNetRequest.Rule[];
  cosmeticSelectors: string[];
  cosmeticExceptions: string[];
  proceduralRules: ProceduralRule[];
  scriptlets: ScriptletRule[];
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

const SUPPORTED_SCRIPTLETS = new Set([
  'set-constant',
  'abort-on-property-read',
  'addEventListener-defuser',
  'json-prune'
]);

const MAX_DYNAMIC_RULES = 4500;
const ASCII_PATTERN = /^[\x21-\x7E]+$/;

function parseScriptletRule(line: string): ScriptletRule | null {
  const match = line.match(/^(?:(?:www\.|m\.)?youtube\.com)?##\+js\((.+)\)$/);
  if (!match?.[1]) return null;
  const parts = match[1].split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;

  const name = parts[0].replace(/\.js$/i, '');
  if (!SUPPORTED_SCRIPTLETS.has(name)) return null;

  return {
    name,
    args: parts.slice(1)
  };
}

function parseCosmeticException(line: string): string | null {
  const match = line.match(/^(?:(?:www\.|m\.)?youtube\.com)?#@#(.+)$/);
  if (!match?.[1]) return null;
  const selector = match[1].trim();
  return selector || null;
}

function parseProceduralOrCosmetic(
  line: string
): { kind: 'cosmetic'; selector: string } | { kind: 'procedural'; rule: ProceduralRule } | null {
  const match = line.match(/^(?:(?:www\.|m\.)?youtube\.com)?#(?:\?#)?#(.+)$/);
  if (!match?.[1]) return null;
  const body = match[1].trim();
  if (!body || body.startsWith('+js(')) return null;

  const xpathMatch = body.match(/^:xpath\((.+)\)$/);
  if (xpathMatch?.[1]) {
    return {
      kind: 'procedural',
      rule: {
        selector: '*',
        mode: 'xpath',
        pattern: xpathMatch[1].trim()
      }
    };
  }

  const hasTextMatch = body.match(/^(.*?):has-text\((.+)\)$/);
  if (hasTextMatch) {
    const baseSelector = hasTextMatch[1].trim() || '*';
    const pattern = hasTextMatch[2].trim();
    if (!pattern) return null;
    return {
      kind: 'procedural',
      rule: {
        selector: baseSelector,
        mode: 'has-text',
        pattern
      }
    };
  }

  return { kind: 'cosmetic', selector: body };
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
  const exceptionSet = new Set<string>();
  const proceduralRules: ProceduralRule[] = [];
  const scriptlets: ScriptletRule[] = [];

  const stats: FilterCompilerStats = {
    totalLines: 0,
    networkBlockRules: 0,
    networkAllowRules: 0,
    cosmeticRules: 0,
    proceduralRules: 0,
    scriptletRules: 0,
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

    if (trimmed.includes('##+js(')) {
      const scriptlet = parseScriptletRule(trimmed);
      if (scriptlet) {
        scriptlets.push(scriptlet);
        stats.scriptletRules += 1;
      } else {
        stats.skippedLines += 1;
      }
      continue;
    }

    if (trimmed.includes('#@#')) {
      const exc = parseCosmeticException(trimmed);
      if (exc) {
        exceptionSet.add(exc);
      } else {
        stats.skippedLines += 1;
      }
      continue;
    }

    if (trimmed.includes('##') || trimmed.includes('#?#')) {
      const parsedCosmetic = parseProceduralOrCosmetic(trimmed);
      if (!parsedCosmetic) {
        stats.skippedLines += 1;
      } else if (parsedCosmetic.kind === 'cosmetic') {
        cosmeticSet.add(parsedCosmetic.selector);
        stats.cosmeticRules += 1;
      } else {
        proceduralRules.push(parsedCosmetic.rule);
        stats.proceduralRules += 1;
      }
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

  for (const exc of exceptionSet) {
    cosmeticSet.delete(exc);
  }

  return {
    rules,
    cosmeticSelectors: Array.from(cosmeticSet),
    cosmeticExceptions: Array.from(exceptionSet),
    proceduralRules,
    scriptlets,
    stats
  };
}