import { describe, expect, it } from 'vitest';
import { compileFilterList } from '@/background/filter-compiler';

describe('ABP / uBO Filter Compiler', () => {
  it('compiles block rules, allow exceptions, cosmetics, exceptions, procedural rules, and scriptlets', () => {
    const raw = [
      '! Header comment',
      '[Adblock Plus 2.0]',
      '||doubleclick.net^$script,xhr,third-party',
      '@@||youtube.com/api/stats/watchtime$xhr,important',
      '||ads.example.com^$domain=youtube.com|~music.youtube.com',
      'youtube.com##.promo-banner',
      'youtube.com##.whitelisted-card',
      'youtube.com#@#.whitelisted-card',
      'youtube.com##ytd-rich-item-renderer:has-text(/Sponsored/i)',
      'youtube.com##:xpath(//ytd-ad-slot-renderer)',
      'youtube.com##+js(set-constant, ytInitialPlayerResponse.adPlacements, emptyArr)',
      'youtube.com##+js(unsupported-scriptlet, foo)'
    ].join('\n');

    const output = compileFilterList(raw, ['tracker.custom.org'], 1000);

    expect(output.stats.networkBlockRules).toBe(3);
    expect(output.stats.networkAllowRules).toBe(1);
    expect(output.stats.cosmeticRules).toBe(2);
    expect(output.stats.proceduralRules).toBe(2);
    expect(output.stats.scriptletRules).toBe(1);
    expect(output.stats.skippedLines).toBe(3);
    expect(output.cosmeticSelectors).toEqual(['.promo-banner']);
    expect(output.cosmeticExceptions).toEqual(['.whitelisted-card']);
    expect(output.proceduralRules).toHaveLength(2);
    expect(output.scriptlets).toEqual([
      { name: 'set-constant', args: ['ytInitialPlayerResponse.adPlacements', 'emptyArr'] }
    ]);

    const doubleclickRule = output.rules[1];
    expect(doubleclickRule.action.type).toBe('block');
    expect(doubleclickRule.condition.domainType).toBe('thirdParty');
    expect(doubleclickRule.condition.resourceTypes).toEqual(['script', 'xmlhttprequest']);

    const allowRule = output.rules[2];
    expect(allowRule.action.type).toBe('allow');
    expect(allowRule.priority).toBe(20);
  });
});