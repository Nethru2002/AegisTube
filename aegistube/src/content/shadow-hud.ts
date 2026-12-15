import { CATEGORY_META } from '@/shared/constants';
import { t } from '@/shared/i18n';
import {
  SponsorActionType,
  SponsorCategory,
  SponsorSegment,
  SponsorSubmissionPayload,
  SponsorVoteType
} from '@/shared/types';
import { formatTimestamp, parseTimestamp } from '@/shared/youtube';

export interface ToastOptions {
  onUndo?: () => void;
  onUpvote?: () => Promise<void> | void;
  onDownvote?: () => Promise<void> | void;
}

export interface ComposerCallbacks {
  getVideoId: () => string | null;
  getCurrentTime: () => number;
  getDuration: () => number;
  getSegments: () => SponsorSegment[];
  seekTo: (time: number) => void;
  onSubmit: (payload: SponsorSubmissionPayload) => Promise<void>;
  onVote: (uuid: string, voteType: SponsorVoteType) => Promise<void>;
}

export class ShadowHud {
  private host: HTMLElement | null = null;
  private shadow: ShadowRoot | null = null;
  private toastTimer: number | null = null;
  private markerContainer: HTMLElement | null = null;
  private composerOpen = false;
  private startSec = 0;
  private endSec = 0;
  private selectedCategory: SponsorCategory = 'sponsor';
  private selectedAction: SponsorActionType = 'skip';
  private callbacks: ComposerCallbacks | null = null;

  public bindComposerCallbacks(callbacks: ComposerCallbacks): void {
    this.callbacks = callbacks;
  }

  public mount(): void {
    if (this.host && this.host.isConnected) return;
    const mountTarget = document.body || document.documentElement;
    if (!mountTarget) return;

    this.host = document.createElement('aegistube-hud-root');
    this.host.style.position = 'fixed';
    this.host.style.bottom = '24px';
    this.host.style.right = '24px';
    this.host.style.zIndex = '2147483647';
    this.host.style.pointerEvents = 'none';
    this.host.style.display = 'flex';
    this.host.style.flexDirection = 'column';
    this.host.style.alignItems = 'flex-end';
    this.host.style.gap = '10px';

    this.shadow = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, sans-serif; }
      .toast {
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 10px;
        background: rgba(15, 23, 42, 0.94);
        backdrop-filter: blur(12px);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 12px;
        padding: 10px 14px;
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
      .btn {
        background: rgba(56, 189, 248, 0.16);
        color: #38bdf8;
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 8px;
        padding: 4px 9px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn:hover { background: rgba(56, 189, 248, 0.28); }
      .btn-vote {
        background: rgba(148, 163, 184, 0.12);
        color: #e2e8f0;
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 7px;
        padding: 3px 8px;
        font-size: 12px;
        cursor: pointer;
      }
      .btn-vote:hover { background: rgba(148, 163, 184, 0.25); }
      .composer {
        pointer-events: auto;
        width: 340px;
        max-height: 480px;
        overflow-y: auto;
        background: rgba(2, 6, 23, 0.96);
        backdrop-filter: blur(16px);
        color: #f8fafc;
        border: 1px solid rgba(51, 65, 85, 0.9);
        border-radius: 16px;
        padding: 14px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65);
      }
      .composer-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
      }
      .composer-title {
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.03em;
        color: #38bdf8;
      }
      .close-btn {
        background: transparent;
        border: none;
        color: #94a3b8;
        font-size: 16px;
        cursor: pointer;
        padding: 2px 6px;
      }
      .close-btn:hover { color: #f8fafc; }
      .row {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: 8px;
        margin-bottom: 8px;
      }
      .field-label {
        font-size: 11px;
        color: #94a3b8;
        margin-bottom: 4px;
        display: block;
      }
      .input, .select {
        width: 100%;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 8px;
        padding: 6px 9px;
        font-size: 12px;
        outline: none;
      }
      .input:focus, .select:focus { border-color: #38bdf8; }
      .submit-btn {
        width: 100%;
        margin-top: 6px;
        background: #0ea5e9;
        color: #020617;
        border: none;
        border-radius: 9px;
        padding: 8px 12px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .submit-btn:hover { background: #38bdf8; }
      .submit-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .status {
        margin-top: 8px;
        font-size: 11px;
        color: #38bdf8;
      }
      .status.error { color: #fb7185; }
      .seg-list {
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid #1e293b;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .seg-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        background: rgba(15, 23, 42, 0.8);
        border: 1px solid #1e293b;
        border-radius: 9px;
        padding: 6px 8px;
        font-size: 11px;
      }
      .seg-link {
        background: transparent;
        border: none;
        color: #e2e8f0;
        cursor: pointer;
        text-align: left;
        padding: 0;
        font-size: 11px;
      }
      .seg-link:hover { color: #38bdf8; }
      .vote-group { display: flex; gap: 4px; align-items: center; }
    `;

    const composerSlot = document.createElement('div');
    composerSlot.id = 'composer-slot';

    const toastSlot = document.createElement('div');
    toastSlot.id = 'toast-slot';

    this.shadow.append(style, composerSlot, toastSlot);
    mountTarget.appendChild(this.host);
  }

  public ensurePlayerButton(): void {
    const controls = document.querySelector<HTMLElement>('.ytp-right-controls');
    if (!controls) return;
    if (document.getElementById('aegistube-player-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'aegistube-player-btn';
    btn.className = 'ytp-button';
    btn.type = 'button';
    btn.title = t('hudPlayerBtnTitle', 'AegisTube: Mark or Vote Sponsor Segments');
    btn.style.display = 'inline-flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    btn.style.verticalAlign = 'top';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    const shield = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    shield.setAttribute('d', 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z');
    const scissorDot = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    scissorDot.setAttribute('d', 'M9 12l2 2 4-4');
    svg.append(shield, scissorDot);

    btn.appendChild(svg);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleComposer();
    });

    controls.prepend(btn);
  }

  public toggleComposer(forceState?: boolean): void {
    this.mount();
    this.composerOpen = forceState ?? !this.composerOpen;
    if (this.composerOpen && this.callbacks) {
      const now = this.callbacks.getCurrentTime();
      if (this.endSec <= this.startSec) {
        this.startSec = Math.max(0, now - 5);
        this.endSec = now;
      }
    }
    this.renderComposer();
  }

  public refreshComposerIfOpen(): void {
    if (this.composerOpen) {
      this.renderComposer();
    }
  }

  private renderComposer(): void {
    if (!this.shadow) return;
    const slot = this.shadow.getElementById('composer-slot');
    if (!slot) return;

    slot.innerHTML = '';
    if (!this.composerOpen || !this.callbacks) return;

    const cb = this.callbacks;
    const videoId = cb.getVideoId();

    const panel = document.createElement('div');
    panel.className = 'composer';
    panel.addEventListener('keydown', (e) => e.stopPropagation());
    panel.addEventListener('keyup', (e) => e.stopPropagation());
    panel.addEventListener('keypress', (e) => e.stopPropagation());

    const header = document.createElement('div');
    header.className = 'composer-header';

    const title = document.createElement('span');
    title.className = 'composer-title';
    title.textContent = t('hudComposerTitle', 'SPONSORBLOCK STUDIO');

    const closeBtn = document.createElement('button');
    closeBtn.className = 'close-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.toggleComposer(false));

    header.append(title, closeBtn);
    panel.appendChild(header);

    const startLabel = document.createElement('label');
    startLabel.className = 'field-label';
    startLabel.textContent = t('hudStartTime', 'Segment Start Time');
    const startRow = document.createElement('div');
    startRow.className = 'row';
    const startInput = document.createElement('input');
    startInput.className = 'input';
    startInput.value = formatTimestamp(this.startSec);
    startInput.addEventListener('change', () => {
      const parsed = parseTimestamp(startInput.value);
      if (parsed !== null) this.startSec = parsed;
    });
    const setStartBtn = document.createElement('button');
    setStartBtn.className = 'btn';
    setStartBtn.type = 'button';
    setStartBtn.textContent = t('hudNow', 'Now');
    setStartBtn.addEventListener('click', () => {
      this.startSec = cb.getCurrentTime();
      startInput.value = formatTimestamp(this.startSec);
    });
    startRow.append(startInput, setStartBtn);

    const endLabel = document.createElement('label');
    endLabel.className = 'field-label';
    endLabel.textContent = t('hudEndTime', 'Segment End Time');
    const endRow = document.createElement('div');
    endRow.className = 'row';
    const endInput = document.createElement('input');
    endInput.className = 'input';
    endInput.value = formatTimestamp(this.endSec);
    endInput.addEventListener('change', () => {
      const parsed = parseTimestamp(endInput.value);
      if (parsed !== null) this.endSec = parsed;
    });
    const setEndBtn = document.createElement('button');
    setEndBtn.className = 'btn';
    setEndBtn.type = 'button';
    setEndBtn.textContent = t('hudNow', 'Now');
    setEndBtn.addEventListener('click', () => {
      this.endSec = cb.getCurrentTime();
      endInput.value = formatTimestamp(this.endSec);
    });
    endRow.append(endInput, setEndBtn);

    const catLabel = document.createElement('label');
    catLabel.className = 'field-label';
    catLabel.textContent = t('hudCategoryAction', 'Category & Action');
    const metaRow = document.createElement('div');
    metaRow.className = 'row';
    metaRow.style.gridTemplateColumns = '1fr 96px';

    const catSelect = document.createElement('select');
    catSelect.className = 'select';
    (Object.keys(CATEGORY_META) as SponsorCategory[]).forEach((cat) => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = CATEGORY_META[cat].label;
      opt.selected = cat === this.selectedCategory;
      catSelect.appendChild(opt);
    });
    catSelect.addEventListener('change', () => {
      this.selectedCategory = catSelect.value as SponsorCategory;
    });

    const actionSelect = document.createElement('select');
    actionSelect.className = 'select';
    (['skip', 'mute'] as SponsorActionType[]).forEach((act) => {
      const opt = document.createElement('option');
      opt.value = act;
      opt.textContent = act.toUpperCase();
      opt.selected = act === this.selectedAction;
      actionSelect.appendChild(opt);
    });
    actionSelect.addEventListener('change', () => {
      this.selectedAction = actionSelect.value as SponsorActionType;
    });
    metaRow.append(catSelect, actionSelect);

    const statusLine = document.createElement('div');
    statusLine.className = 'status';

    const submitBtn = document.createElement('button');
    submitBtn.className = 'submit-btn';
    submitBtn.type = 'button';
    submitBtn.textContent = videoId
      ? t('hudSubmitSegment', 'Submit Segment to SponsorBlock')
      : t('hudOpenVideoFirst', 'Open a video first');
    submitBtn.disabled = !videoId;

    submitBtn.addEventListener('click', async () => {
      if (!videoId) return;
      const parsedStart = parseTimestamp(startInput.value) ?? this.startSec;
      const parsedEnd = parseTimestamp(endInput.value) ?? this.endSec;

      if (parsedEnd <= parsedStart) {
        statusLine.className = 'status error';
        statusLine.textContent = 'End time must be greater than start time.';
        return;
      }

      submitBtn.disabled = true;
      statusLine.className = 'status';
      statusLine.textContent = t('hudSubmitting', 'Submitting segment...');

      try {
        await cb.onSubmit({
          videoId,
          startTime: parsedStart,
          endTime: parsedEnd,
          category: this.selectedCategory,
          actionType: this.selectedAction,
          videoDuration: cb.getDuration()
        });
        statusLine.textContent = t('hudSubmitted', 'Segment submitted and indexed.');
      } catch (err: unknown) {
        statusLine.className = 'status error';
        statusLine.textContent = err instanceof Error ? err.message : 'Submission failed.';
      } finally {
        submitBtn.disabled = false;
      }
    });

    panel.append(startLabel, startRow, endLabel, endRow, catLabel, metaRow, submitBtn, statusLine);

    const segments = cb.getSegments();
    const list = document.createElement('div');
    list.className = 'seg-list';

    const listHeader = document.createElement('span');
    listHeader.className = 'field-label';
    listHeader.textContent = t('hudIndexedCount', 'Indexed Segments ($1)', [
      String(segments.length)
    ]);
    list.appendChild(listHeader);

    segments.forEach((seg) => {
      const item = document.createElement('div');
      item.className = 'seg-item';

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '6px';

      const dot = document.createElement('span');
      dot.className = 'badge';
      dot.style.backgroundColor = CATEGORY_META[seg.category]?.color ?? '#22c55e';

      const jumpBtn = document.createElement('button');
      jumpBtn.className = 'seg-link';
      jumpBtn.type = 'button';
      jumpBtn.textContent = `${CATEGORY_META[seg.category]?.label ?? seg.category} (${formatTimestamp(
        seg.segment[0]
      )} - ${formatTimestamp(seg.segment[1])})`;
      jumpBtn.addEventListener('click', () => cb.seekTo(seg.segment[0]));

      left.append(dot, jumpBtn);

      const voteGroup = document.createElement('div');
      voteGroup.className = 'vote-group';

      const upBtn = document.createElement('button');
      upBtn.className = 'btn-vote';
      upBtn.type = 'button';
      upBtn.textContent = '▲';
      upBtn.addEventListener('click', async () => {
        upBtn.disabled = true;
        try {
          await cb.onVote(seg.UUID, 1);
          statusLine.className = 'status';
          statusLine.textContent = 'Upvoted segment.';
        } catch (err: unknown) {
          statusLine.className = 'status error';
          statusLine.textContent = err instanceof Error ? err.message : 'Vote failed.';
        } finally {
          upBtn.disabled = false;
        }
      });

      const downBtn = document.createElement('button');
      downBtn.className = 'btn-vote';
      downBtn.type = 'button';
      downBtn.textContent = '▼';
      downBtn.addEventListener('click', async () => {
        downBtn.disabled = true;
        try {
          await cb.onVote(seg.UUID, 0);
          statusLine.className = 'status';
          statusLine.textContent = 'Downvoted segment.';
        } catch (err: unknown) {
          statusLine.className = 'status error';
          statusLine.textContent = err instanceof Error ? err.message : 'Vote failed.';
        } finally {
          downBtn.disabled = false;
        }
      });

      voteGroup.append(upBtn, downBtn);
      item.append(left, voteGroup);
      list.appendChild(item);
    });

    panel.appendChild(list);
    slot.appendChild(panel);
  }

  public showToast(message: string, accentColor: string, options?: ToastOptions): void {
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

    if (options?.onUndo) {
      const undo = options.onUndo;
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.type = 'button';
      btn.textContent = t('hudUndo', 'Undo');
      btn.addEventListener('click', () => {
        undo();
        toast.classList.remove('visible');
      });
      toast.appendChild(btn);
    }

    if (options?.onUpvote) {
      const upvote = options.onUpvote;
      const upBtn = document.createElement('button');
      upBtn.className = 'btn-vote';
      upBtn.type = 'button';
      upBtn.textContent = '▲';
      upBtn.addEventListener('click', () => {
        void upvote();
        upBtn.textContent = '✓';
        upBtn.disabled = true;
      });
      toast.appendChild(upBtn);
    }

    if (options?.onDownvote) {
      const downvote = options.onDownvote;
      const downBtn = document.createElement('button');
      downBtn.className = 'btn-vote';
      downBtn.type = 'button';
      downBtn.textContent = '▼';
      downBtn.addEventListener('click', () => {
        void downvote();
        downBtn.textContent = '✓';
        downBtn.disabled = true;
      });
      toast.appendChild(downBtn);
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
    }, 4200);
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
    const playerBtn = document.getElementById('aegistube-player-btn');
    if (playerBtn) {
      playerBtn.remove();
    }
    if (this.host) {
      this.host.remove();
      this.host = null;
      this.shadow = null;
    }
  }
}