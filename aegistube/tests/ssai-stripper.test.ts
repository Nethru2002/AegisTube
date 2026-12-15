import { describe, expect, it } from 'vitest';
import { stripDashManifest, stripHlsManifest } from '@/main-world/ssai-stream-stripper';

describe('SSAI Stream Manifest Stripper', () => {
  it('strips HLS CUE-OUT ad blocks, DATERANGE interstitials, and oad segments', () => {
    const hls = [
      '#EXTM3U',
      '#EXT-X-VERSION:3',
      '#EXTINF:5.0,',
      'https://rr1.googlevideo.com/seg1.ts',
      '#EXT-X-CUE-OUT:DURATION=15.0',
      '#EXTINF:5.0,',
      'https://rr1.googlevideo.com/ad1.ts',
      '#EXTINF:5.0,',
      'https://rr1.googlevideo.com/ad2.ts',
      '#EXT-X-CUE-IN',
      '#EXT-X-DATERANGE:ID="ad-1",SCTE35-OUT=0xFC',
      '#EXTINF:5.0,',
      'https://rr1.googlevideo.com/videoplayback?oad=1&id=99',
      '#EXTINF:5.0,',
      'https://rr1.googlevideo.com/seg2.ts'
    ].join('\n');

    const result = stripHlsManifest(hls);
    expect(result.strippedSegments).toBe(4);
    expect(result.text).toContain('seg1.ts');
    expect(result.text).toContain('seg2.ts');
    expect(result.text).not.toContain('ad1.ts');
    expect(result.text).not.toContain('ad2.ts');
    expect(result.text).not.toContain('oad=1');
    expect(result.text).not.toContain('SCTE35-OUT');
  });

  it('strips DASH ad Period blocks while preserving content periods', () => {
    const mpd = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<MPD type="static">',
      '  <Period id="preroll-ad-0"><AdaptationSet><BaseURL>https://googlevideo.com/ad.mp4</BaseURL></AdaptationSet></Period>',
      '  <Period id="main-content-1"><AdaptationSet><BaseURL>https://googlevideo.com/content.mp4</BaseURL></AdaptationSet></Period>',
      '</MPD>'
    ].join('\n');

    const result = stripDashManifest(mpd);
    expect(result.strippedPeriods).toBe(1);
    expect(result.text).toContain('main-content-1');
    expect(result.text).not.toContain('preroll-ad-0');
  });
});