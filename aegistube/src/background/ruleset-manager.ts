import { FilterCompilerStats, NetworkSettings } from '@/shared/types';
import { compileFilterList } from './filter-compiler';

const CORE_RULESET_ID = 'aegistube_core_rules';
const DYNAMIC_RULE_ID_OFFSET = 1000;

export class RulesetManager {
  public async sync(
    enabledGlobally: boolean,
    network: NetworkSettings
  ): Promise<FilterCompilerStats> {
    const enableCore = enabledGlobally && network.coreRulesetEnabled;

    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enableCore ? [CORE_RULESET_ID] : [],
      disableRulesetIds: enableCore ? [] : [CORE_RULESET_ID]
    });

    const existingDynamic = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existingDynamic.map((rule) => rule.id);

    const compiled = compileFilterList(
      network.rawFilterRules,
      network.customBlockedDomains,
      DYNAMIC_RULE_ID_OFFSET
    );

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules: enabledGlobally ? compiled.rules : []
    });

    return compiled.stats;
  }
}