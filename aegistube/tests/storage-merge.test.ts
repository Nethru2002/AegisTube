import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import { mergeSettings } from '@/shared/storage';
import { ExtensionSettings } from '@/shared/types';

describe('Storage Schema Merge Guard', () => {
  it('fills missing nested sections from partial legacy JSON imports', () => {
    const legacyPartial = {
      adGuardEnabled: false,
      audio: {
        normalizerEnabled: true
      }
    } as unknown as Partial<ExtensionSettings>;

    const merged = mergeSettings(legacyPartial);

    expect(merged.adGuardEnabled).toBe(false);
    expect(merged.audio.normalizerEnabled).toBe(true);
    expect(merged.audio.eqBands).toEqual([0, 0, 0, 0, 0]);
    expect(merged.fallback).toEqual(DEFAULT_SETTINGS.fallback);
    expect(merged.media).toEqual(DEFAULT_SETTINGS.media);
    expect(merged.sync).toEqual(DEFAULT_SETTINGS.sync);
  });

  it('recovers safely from corrupted array or non-object fields', () => {
    const malformed = {
      audio: {
        eqBands: 'corrupted'
      },
      network: {
        customBlockedDomains: 123,
        subscriptions: null
      }
    } as unknown as Partial<ExtensionSettings>;

    const merged = mergeSettings(malformed);

    expect(merged.audio.eqBands).toEqual([0, 0, 0, 0, 0]);
    expect(merged.network.customBlockedDomains).toEqual([]);
    expect(merged.network.subscriptions).toEqual([]);
  });
});