import { describe, expect, it } from 'vitest';
import {
  parseIsoBmffEmsgCues,
  stripDashManifest,
  stripHlsManifest
} from '@/main-world/ssai-stream-stripper';

function buildEmsgV0Box(scheme: string, value: string, timescale: number, duration: number, id: number): Uint8Array {
  const enc = new TextEncoder();
  const schemeBytes = enc.encode(scheme);
  const valBytes = enc.encode(value);
  const totalSize = 12 + schemeBytes.length + 1 + valBytes.length + 1 + 16;
  const buf = new ArrayBuffer(totalSize);
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);

  view.setUint32(0, totalSize, false);
  bytes.set(enc.encode('emsg'), 4);
  bytes[8] = 0;
  let offset = 12;
  bytes.set(schemeBytes, offset);
  offset += schemeBytes.length;
  bytes[offset] = 0;
  offset += 1;
  bytes.set(valBytes, offset);
  offset += valBytes.length;
  bytes[offset] = 0;
  offset += 1;
  view.setUint32(offset, timescale, false);
  view.setUint32(offset + 4, 0, false);
  view.setUint32(offset + 8, duration, false);
  view.setUint32(offset + 12, id, false);

  return bytes;
}

describe('SSAI Stream Manifest & Binary Stripper', () => {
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

  it('parses ISO BMFF emsg SCTE-35 binary cues without touching media payload', () => {
    const emsg = buildEmsgV0Box('urn:scte:scte35:2013:bin', 'midroll-ad', 1000, 15000, 77);
    const cues = parseIsoBmffEmsgCues(emsg);

    expect(cues).toHaveLength(1);
    expect(cues[0].schemeIdUri).toBe('urn:scte:scte35:2013:bin');
    expect(cues[0].durationSeconds).toBe(15);
    expect(cues[0].id).toBe(77);
  });
});