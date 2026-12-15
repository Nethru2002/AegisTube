import { describe, expect, it } from 'vitest';
import { compileFilterList } from '@/background/filter-compiler';
import { evaluateMv2WebRequest } from '@/background/ruleset-manager';

describe('MV2 webRequestBlocking Evaluator', () => {
  it('blocks matching third-party ad requests and respects allow exceptions', () => {
    const compiled = compileFilterList(
      [
        '||doubleclick.net^$script,third-party',
        '||youtube.com/api/stats/qoe*$xhr',
        '@@||youtube.com/api/stats/qoe*allow=1$xhr,important'
      ].join('\n'),
      [],
      1000
    );

    expect(
      evaluateMv2WebRequest(
        'https://static.doubleclick.net/instream/ad.js',
        'script',
        'https://www.youtube.com/watch?v=123',
        compiled.rules
      )
    ).toBe(true);

    expect(
      evaluateMv2WebRequest(
        'https://www.youtube.com/api/stats/qoe?adformat=1',
        'xmlhttprequest',
        'https://www.youtube.com/watch?v=123',
        compiled.rules
      )
    ).toBe(true);

    expect(
      evaluateMv2WebRequest(
        'https://www.youtube.com/api/stats/qoe?allow=1',
        'xmlhttprequest',
        'https://www.youtube.com/watch?v=123',
        compiled.rules
      )
    ).toBe(false);
  });
});