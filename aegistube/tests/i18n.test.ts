import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { t } from '@/shared/i18n';

function loadLocaleKeys(locale: string): string[] {
  const filePath = resolve(process.cwd(), 'public', '_locales', locale, 'messages.json');
  const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, unknown>;
  return Object.keys(parsed).sort();
}

describe('i18n Engine & Locale Parity', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('replaces positional substitutions in fallback mode', () => {
    const out = t('hudSkippedToast', 'Skipped $1 ($2s)', ['Paid Sponsor', '30']);
    expect(out).toBe('Skipped Paid Sponsor (30s)');
  });

  it('prefers chrome.i18n.getMessage when available', () => {
    vi.stubGlobal('chrome', {
      i18n: {
        getMessage: vi.fn().mockReturnValue('Protección Activa')
      }
    });

    expect(t('statusProtected', 'Protection Active')).toBe('Protección Activa');
  });

  it('maintains identical translation keys across en, es, and ja locales', () => {
    const enKeys = loadLocaleKeys('en');
    const esKeys = loadLocaleKeys('es');
    const jaKeys = loadLocaleKeys('ja');

    expect(enKeys.length).toBeGreaterThan(50);
    expect(esKeys).toEqual(enKeys);
    expect(jaKeys).toEqual(enKeys);
  });
});