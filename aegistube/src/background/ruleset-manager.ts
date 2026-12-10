import { NetworkSettings } from '@/shared/types';

const CORE_RULESET_ID = 'aegistube_core_rules';
const DYNAMIC_RULE_ID_OFFSET = 1000;

export class RulesetManager {
  public async sync(enabledGlobally: boolean, network: NetworkSettings): Promise<void> {
    const enableCore = enabledGlobally && network.coreRulesetEnabled;

    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enableCore ? [CORE_RULESET_ID] : [],
      disableRulesetIds: enableCore ? [] : [CORE_RULESET_ID]
    });

    const existingDynamic = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existingDynamic.map((rule) => rule.id);

    const addRules: chrome.declarativeNetRequest.Rule[] = [];
    if (enabledGlobally) {
      const sanitized = network.customBlockedDomains
        .map((domain) => domain.trim().toLowerCase())
        .filter((domain) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain));

      sanitized.forEach((domain, index) => {
        addRules.push({
          id: DYNAMIC_RULE_ID_OFFSET + index,
          priority: 2,
          action: { type: chrome.declarativeNetRequest.RuleActionType.BLOCK },
          condition: {
            urlFilter: `||${domain}^`,
            initiatorDomains: ['youtube.com', 'www.youtube.com', 'm.youtube.com']
          }
        });
      });
    }

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules
    });
  }
}