import { describe, expect, it } from 'vitest';
import { compileFilterList } from '@/background/filter-compiler';

describe('ABP / uBO Filter Compiler', () => {
  it('compiles block rules, allow exceptions, modifiers, and cosmetic selectors', () => {
    const raw = [
      '! Header comment',
      '[Adblock Plus 2.0]',
      '||doubleclick.net^$script,xhr,third-party',
      '@@||youtube.com/api/stats/watchtime$xhr,important',
      '||ads.example.com^$domain=youtube.com|~music.youtube.com',
      'youtube.com##.promo-banner'
    ].join('\n');

    const output = compileFilterList(raw, ['tracker.custom.org'], 1000);

    expect(output.stats.networkBlockRules).toBe(3);
    expect(output.stats.networkAllowRules).toBe(1);
    expect(output.stats.cosmeticRules).toBe(1);
    expect(output.stats.skippedLines).toBe(2);
    expect(output.cosmeticSelectors).toEqual(['.promo-banner']);

    const customDomainRule = output.rules[0];
    expect(customDomainRule.id).toBe(1000);
    expect(customDomainRule.condition.urlFilter).toBe('||tracker.custom.org^');

    const doubleclickRule = output.rules[1];
    expect(doubleclickRule.action.type).toBe('block');
    expect(doubleclickRule.condition.domainType).toBe('thirdParty');
    expect(doubleclickRule.condition.resourceTypes).toEqual(['script', 'xmlhttprequest']);

    const allowRule = output.rules[2];
    expect(allowRule.action.type).toBe('allow');
    expect(allowRule.priority).toBe(20);

    const domainScopedRule = output.rules[3];
    expect(domainScopedRule.condition.initiatorDomains).toEqual(['youtube.com']);
    expect(domainScopedRule.condition.excludedInitiatorDomains).toEqual(['music.youtube.com']);
  });
});