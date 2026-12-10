import { CATEGORY_META } from '@/shared/constants';
import { SponsorSegment } from '@/shared/types';

export class ShadowHud {
  private host: HTMLElement | null = null;
  private shadow: ShadowRoot | null = null;
  private toastTimer: number | null = null;
  private markerContainer: HTMLElement | null = null;

  public mount(): void {
    if (this.host && document.body.contains(this.host)) return;

    this.host = document.createElement('aegistube-hud-root');
    this.host.style.position = 'fixed';
    this.host.style.bottom = '24px';
    this.host.style.right = '24px';
    this.host.style.zIndex = '2147483647';
    this.host.style.pointerEvents = 'none';

    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      .toast {
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 12px;
        background: rgba(15, 23, 42, 0.92);
        backdrop-filter: blur(12px);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 12px;
        padding: 10px 14px;
        font-family: ui-sans-serif, system-ui, sans-serif;
        font-size: 13px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
        opacity: 0;
        transform: translateY(10px);
        transition: opacity 180ms ease, transform 180ms ease;
      }
      .toast.visible {
        opacity: 1;
        transform: translateY(0);
      }
      .badge {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        flex-shrink: 0;
      }
      .undo-btn {
        background: rgba(56, 189, 248, 0.16);
        color: #38bdf8;
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 8px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .undo-btn:hover {
        background: rgba(56, 189, 248, 0.28);
      }
    `;

    const container = document.createElement('div');
    container.id = 'toast-slot';
    this.shadow.append(style, container);
    document.body.appendChild(this.host);
  }

  public showToast(message: string, accentColor: string, onUndo?: () => void): void {
    this.mount();
    if (!this.shadow) return;

    const slot = this.shadow.getElementById('toast-slot');
    if (!slot) return;

    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }

    slot.innerHTML = '';
    const toast = document.createElement('div');
    toast.className = 'toast';

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.style.backgroundColor = accentColor;

    const text = document.createElement('span');
    text.textContent = message;

    toast.append(badge, text);

    if (onUndo) {
      const btn = document.createElement('button');
      btn.className = 'undo-btn';
      btn.textContent = 'Undo';
      btn.addEventListener('click', () => {
        onUndo();
        toast.classList.remove('visible');
      });
      toast.appendChild(btn);
    }

    slot.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('visible'));

    this.toastTimer = window.setTimeout(() => {
      toast.classList.remove('visible');
      window.setTimeout(() => {
        if (slot.contains(toast)) {
          slot.removeChild(toast);
        }
      }, 200);
    }, 3600);
  }

  public renderTimelineMarkers(
    segments: SponsorSegment[],
    duration: number,
    visible: boolean
  ): void {
    this.clearTimelineMarkers();
    if (!visible || !duration || duration <= 0 || segments.length === 0) return;

    const progressBar = document.querySelector('.ytp-progress-list');
    if (!progressBar) return;

    const wrapper = document.createElement('div');
    wrapper.id = 'aegistube-timeline-markers';
    wrapper.style.position = 'absolute';
    wrapper.style.inset = '0';
    wrapper.style.pointerEvents = 'none';
    wrapper.style.zIndex = '40';

    for (const seg of segments) {
      const [start, end] = seg.segment;
      if (end <= start) continue;

      const leftPct = Math.max(0, Math.min(100, (start / duration) * 100));
      const widthPct = Math.max(0.4, Math.min(100 - leftPct, ((end - start) / duration) * 100));

      const bar = document.createElement('div');
      bar.style.position = 'absolute';
      bar.style.top = '0';
      bar.style.bottom = '0';
      bar.style.left = `${leftPct}%`;
      bar.style.width = `${widthPct}%`;
      bar.style.backgroundColor = CATEGORY_META[seg.category]?.color ?? '#22c55e';
      bar.style.opacity = '0.85';
      wrapper.appendChild(bar);
    }

    progressBar.appendChild(wrapper);
    this.markerContainer = wrapper;
  }

  public clearTimelineMarkers(): void {
    if (this.markerContainer) {
      this.markerContainer.remove();
      this.markerContainer = null;
    }
    const stale = document.getElementById('aegistube-timeline-markers');
    if (stale) {
      stale.remove();
    }
  }

  public destroy(): void {
    this.clearTimelineMarkers();
    if (this.host) {
      this.host.remove();
      this.host = null;
      this.shadow = null;
    }
  }
}