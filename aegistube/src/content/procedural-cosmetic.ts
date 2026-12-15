import { ProceduralRule } from '@/shared/types';

const ENFORCEMENT_PATTERNS = [
  /ad\s*blockers?\s*(?:are\s*not\s*allowed|violate\s*youtube)/i,
  /allow\s*youtube\s*ads/i,
  /video\s*playback\s*will\s*be\s*blocked/i
] as const;

const PROMOTED_BADGE_PATTERNS = [/^\s*sponsored\s*$/i] as const;

export class ProceduralCosmeticEngine {
  private lastScanAt = 0;
  private scheduled = false;
  private userRules: ProceduralRule[] = [];

  public setUserRules(rules: ProceduralRule[]): void {
    this.userRules = rules;
  }

  public scheduleScan(onNeutralized: (count: number) => void): void {
    if (this.scheduled) return;
    this.scheduled = true;

    const now = performance.now();
    const delay = Math.max(0, 120 - (now - this.lastScanAt));

    window.setTimeout(() => {
      this.scheduled = false;
      this.lastScanAt = performance.now();
      const count = this.scanAndNeutralize();
      if (count > 0) {
        onNeutralized(count);
      }
    }, delay);
  }

  public scanAndNeutralize(): number {
    let removed = 0;
    removed += this.neutralizeEnforcementDialogs();
    removed += this.neutralizeSponsoredCards();
    removed += this.applyUserProceduralRules();
    return removed;
  }

  private applyUserProceduralRules(): number {
    let count = 0;
    for (const rule of this.userRules) {
      if (rule.mode === 'xpath') {
        try {
          const snap = document.evaluate(
            rule.pattern,
            document,
            null,
            XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
            null
          );
          for (let i = 0; i < snap.snapshotLength; i += 1) {
            const node = snap.snapshotItem(i);
            if (node instanceof HTMLElement && node.dataset.aegisHidden !== '1') {
              node.dataset.aegisHidden = '1';
              node.style.setProperty('display', 'none', 'important');
              count += 1;
            }
          }
        } catch {
        }
        continue;
      }

      if (rule.mode === 'has-text') {
        try {
          const regex = this.compileTextPattern(rule.pattern);
          const targets = document.querySelectorAll<HTMLElement>(rule.selector);
          targets.forEach((el) => {
            if (el.dataset.aegisHidden === '1') return;
            if (regex.test(el.textContent ?? '')) {
              el.dataset.aegisHidden = '1';
              el.style.setProperty('display', 'none', 'important');
              count += 1;
            }
          });
        } catch {
        }
      }
    }
    return count;
  }

  private compileTextPattern(raw: string): RegExp {
    const regexMatch = raw.match(/^\/(.+)\/([gimsuy]*)$/);
    if (regexMatch) {
      return new RegExp(regexMatch[1], regexMatch[2].replace('g', ''));
    }
    const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped, 'i');
  }

  private neutralizeEnforcementDialogs(): number {
    let count = 0;
    const dialogs = document.querySelectorAll<HTMLElement>(
      'tp-yt-paper-dialog, ytd-enforcement-message-view-model, ytd-popup-container tp-yt-paper-dialog'
    );

    dialogs.forEach((dialog) => {
      if (dialog.dataset.aegisDismissed === '1') return;
      const text = dialog.textContent ?? '';
      const isEnforcement =
        dialog.tagName.toLowerCase() === 'ytd-enforcement-message-view-model' ||
        ENFORCEMENT_PATTERNS.some((regex) => regex.test(text));

      if (!isEnforcement) return;

      dialog.dataset.aegisDismissed = '1';
      dialog.style.setProperty('display', 'none', 'important');
      dialog.remove();
      count += 1;
    });

    if (count > 0) {
      document
        .querySelectorAll<HTMLElement>('tp-yt-iron-overlay-backdrop')
        .forEach((backdrop) => backdrop.remove());

      const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
      if (video && video.paused) {
        void video.play().catch(() => {});
      }
    }

    return count;
  }

  private neutralizeSponsoredCards(): number {
    let count = 0;
    const cards = document.querySelectorAll<HTMLElement>(
      'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer'
    );

    cards.forEach((card) => {
      if (card.dataset.aegisHidden === '1') return;

      if (card.querySelector('ytd-ad-slot-renderer, ad-badge-view-model')) {
        card.dataset.aegisHidden = '1';
        card.style.setProperty('display', 'none', 'important');
        count += 1;
        return;
      }

      const badges = card.querySelectorAll<HTMLElement>(
        '.badge-shape-wiz__text, ytd-badge-supported-renderer span'
      );
      for (const badge of badges) {
        const text = badge.textContent ?? '';
        if (PROMOTED_BADGE_PATTERNS.some((regex) => regex.test(text))) {
          card.dataset.aegisHidden = '1';
          card.style.setProperty('display', 'none', 'important');
          count += 1;
          break;
        }
      }
    });

    return count;
  }
}