import { ContentFilterBundle, FilterCompilerStats, NetworkSettings } from '@/shared/types';
import { compileFilterList } from './filter-compiler';
import { SubscriptionManager } from './subscription-manager';

const CORE_RULESET_ID = 'aegistube_core_rules';
const DYNAMIC_RULE_ID_OFFSET = 1000;

export class RulesetManager {
  private readonly subscriptions = new SubscriptionManager();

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
    const enableCore = enabledGlobally && network.coreRulesetEnabled;

    await chrome.declarativeNetRequest.updateEnabledRulesets({
      enableRulesetIds: enableCore ? [CORE_RULESET_ID] : [],
      disableRulesetIds: enableCore ? [] : [CORE_RULESET_ID]
    });

    const existingDynamic = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = existingDynamic.map((rule) => rule.id);

    const compiled = await this.compileCombined(network);

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds,
      addRules: enabledGlobally ? compiled.rules : []
    });

    return compiled.stats;
  }
}