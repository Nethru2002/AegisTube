import { describe, expect, it } from 'vitest';
import {
  detectSsaiPlayerAnomaly,
  hasAdPlaybackUrlParams
} from '@/main-world/ssai-heuristic';

describe('SSAI Player Heuristic Detector', () => {
  it('detects SSAI ads via adState, adformat, video_id mismatch, or duration + url signal', () => {
    expect(
      detectSsaiPlayerAnomaly('dQw4w9WgXcQ', {
        adState: 0,
        playerVideoId: 'dQw4w9WgXcQ'
      })
    ).toBe(false);

    expect(
      detectSsaiPlayerAnomaly('dQw4w9WgXcQ', {
        adState: 1,
        playerVideoId: 'dQw4w9WgXcQ'
      })
    ).toBe(true);

    expect(
      detectSsaiPlayerAnomaly('dQw4w9WgXcQ', {
        adState: 0,
        playerVideoId: 'adVid_12345'
      })
    ).toBe(true);

    expect(
      detectSsaiPlayerAnomaly('dQw4w9WgXcQ', {
        adformat: '15_2_1'
      })
    ).toBe(true);

    expect(
      detectSsaiPlayerAnomaly('dQw4w9WgXcQ', {
        recentAdUrlSignal: true,
        currentMediaDuration: 15,
        expectedMainDuration: 600
      })
    ).toBe(true);

    expect(
      detectSsaiPlayerAnomaly('dQw4w9WgXcQ', {
        recentAdUrlSignal: true,
        currentMediaDuration: 600,
        expectedMainDuration: 600
      })
    ).toBe(false);
  });

  it('flags googlevideo videoplayback URLs carrying ad parameters', () => {
    expect(
      hasAdPlaybackUrlParams('https://rr1---sn.googlevideo.com/videoplayback?id=abc&oad=1')
    ).toBe(true);

    expect(
      hasAdPlaybackUrlParams('https://rr1---sn.googlevideo.com/videoplayback?id=abc&ctier=L')
    ).toBe(true);

    expect(
      hasAdPlaybackUrlParams('https://rr1---sn.googlevideo.com/videoplayback?id=abc&itag=248')
    ).toBe(false);
  });
});