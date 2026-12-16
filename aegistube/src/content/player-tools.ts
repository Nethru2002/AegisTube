import { ExtensionSettings } from '@/shared/types';
import { extractVideoId } from '@/shared/youtube';
import { ShadowHud } from './shadow-hud';

const SPEED_CYCLE = [1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0] as const;

export class PlayerTools {
  private settings: ExtensionSettings;
  private readonly hud: ShadowHud;
  private channelSpeedOverride: number | undefined;
  private currentVideoId: string | null = null;
  private lastAppliedRateSignature = '';
  private boundPlayer: HTMLElement | null = null;
  private boundVideo: HTMLVideoElement | null = null;
  private speedButton: HTMLButtonElement | null = null;
  private initializedGlobalListeners = false;

  private readonly onPlayerWheelBound: (e: WheelEvent) => void;
  private readonly onRateChangeBound: () => void;
  private readonly onLoadedMetadataBound: () => void;

  constructor(settings: ExtensionSettings, hud: ShadowHud) {
    this.settings = settings;
    this.hud = hud;
    this.onPlayerWheelBound = (e) => this.handlePlayerWheel(e);
    this.onRateChangeBound = () => this.syncSpeedBadge();
    this.onLoadedMetadataBound = () => this.applyTargetSpeed(false);
  }

  public updateSettings(settings: ExtensionSettings): void {
    this.settings = settings;
    this.applyTargetSpeed(true);
    this.syncSpeedBadge();
  }

  public setChannelSpeedOverride(rate: number | undefined): void {
    if (this.channelSpeedOverride === rate) return;
    this.channelSpeedOverride = rate;
    this.applyTargetSpeed(true);
  }

  public onVideoNavigated(videoId: string | null): void {
    this.currentVideoId = videoId;
    this.lastAppliedRateSignature = '';
    this.attach();
    this.applyTargetSpeed(false);
  }

  public attach(): void {
    this.installGlobalShortcuts();

    const controls = document.querySelector<HTMLElement>('.ytp-right-controls');
    const player = document.querySelector<HTMLElement>('#movie_player');
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');

    if (player && this.boundPlayer !== player) {
      if (this.boundPlayer) {
        this.boundPlayer.removeEventListener('wheel', this.onPlayerWheelBound);
      }
      this.boundPlayer = player;
      player.addEventListener('wheel', this.onPlayerWheelBound, { passive: false });
    }

    if (video && this.boundVideo !== video) {
      if (this.boundVideo) {
        this.boundVideo.removeEventListener('ratechange', this.onRateChangeBound);
        this.boundVideo.removeEventListener('loadedmetadata', this.onLoadedMetadataBound);
      }
      this.boundVideo = video;
      video.addEventListener('ratechange', this.onRateChangeBound);
      video.addEventListener('loadedmetadata', this.onLoadedMetadataBound);
      this.syncSpeedBadge();
    }

    if (controls) {
      this.ensureControlButtons(controls);
    }
  }

  public captureScreenshot(): void {
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      this.hud.showToast('No active video frame to capture', '#fb7185');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) {
          this.hud.showToast('Failed to encode PNG screenshot', '#fb7185');
          return;
        }
        const url = URL.createObjectURL(blob);
        const videoId = this.currentVideoId ?? extractVideoId(window.location.href) ?? 'video';
        const stamp = Math.floor(video.currentTime);
        const link = document.createElement('a');
        link.href = url;
        link.download = `aegistube-${videoId}-${stamp}s.png`;
        link.click();
        URL.revokeObjectURL(url);
        this.hud.showToast(
          `Captured ${canvas.width}x${canvas.height} PNG frame`,
          '#38bdf8'
        );
      }, 'image/png');
    } catch {
      this.hud.showToast('Frame capture blocked by stream DRM', '#fb7185');
    }
  }

  public async togglePictureInPicture(): Promise<void> {
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!video) return;

    if (!document.pictureInPictureEnabled) {
      this.hud.showToast('Picture-in-Picture is disabled in browser', '#fb7185');
      return;
    }

    try {
      if (document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      this.hud.showToast('Could not toggle Picture-in-Picture', '#fb7185');
    }
  }

  public adjustSpeed(delta: number): void {
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!video) return;

    const next = Math.max(0.25, Math.min(16, Math.round((video.playbackRate + delta) * 100) / 100));
    this.setPlaybackRate(next, true);
  }

  public setPlaybackRate(rate: number, showFeedback = false): void {
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!video || this.isAdPlaybackActive()) return;

    const clamped = Math.max(0.25, Math.min(16, Math.round(rate * 100) / 100));
    try {
      video.playbackRate = clamped;
      this.syncSpeedBadge();
      if (showFeedback) {
        this.hud.showToast(`Playback speed: ${clamped.toFixed(2).replace(/\.00$/, '')}x`, '#38bdf8');
      }
    } catch {
    }
  }

  private isAdPlaybackActive(): boolean {
    const player = document.querySelector<HTMLElement>('#movie_player');
    const isSsaiAdActive = document.documentElement.dataset.aegisSsaiAdActive === '1';
    return Boolean(
      player?.classList.contains('ad-showing') ||
        player?.classList.contains('ad-interrupting') ||
        isSsaiAdActive
    );
  }

  private applyTargetSpeed(force: boolean): void {
    if (!this.settings.enabled) return;

    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!video || this.isAdPlaybackActive()) return;

    const targetRate = this.channelSpeedOverride ?? this.settings.media.defaultPlaybackRate;
    const shouldEnforce =
      this.channelSpeedOverride !== undefined ||
      this.settings.media.lockPlaybackRate ||
      targetRate !== 1.0;

    if (!shouldEnforce) return;

    const signature = `${this.currentVideoId ?? 'none'}:${targetRate}`;
    if (!force && !this.settings.media.lockPlaybackRate && this.lastAppliedRateSignature === signature) {
      return;
    }

    this.lastAppliedRateSignature = signature;
    this.setPlaybackRate(targetRate, false);
  }

  private syncSpeedBadge(): void {
    if (!this.speedButton) return;
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    const rate = video?.playbackRate ?? this.settings.media.defaultPlaybackRate;
    const formatted = Number.isInteger(rate) ? `${rate}.0x` : `${Number(rate.toFixed(2))}x`;
    this.speedButton.textContent = formatted;
  }

  private ensureControlButtons(controls: HTMLElement): void {
    if (!document.getElementById('aegistube-speed-btn')) {
      const speedBtn = document.createElement('button');
      speedBtn.id = 'aegistube-speed-btn';
      speedBtn.className = 'ytp-button';
      speedBtn.type = 'button';
      speedBtn.title = 'Click to cycle speed or scroll wheel to fine-tune (0.1x)';
      speedBtn.style.width = 'auto';
      speedBtn.style.minWidth = '42px';
      speedBtn.style.padding = '0 6px';
      speedBtn.style.fontSize = '12px';
      speedBtn.style.fontWeight = '700';
      speedBtn.style.verticalAlign = 'top';
      speedBtn.style.color = '#38bdf8';

      speedBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
        const current = video?.playbackRate ?? 1.0;
        const next = SPEED_CYCLE.find((s) => s > current + 0.01) ?? SPEED_CYCLE[0];
        this.setPlaybackRate(next, true);
      });

      speedBtn.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          const delta = e.deltaY < 0 ? 0.1 : -0.1;
          this.adjustSpeed(delta);
        },
        { passive: false }
      );

      this.speedButton = speedBtn;
      this.syncSpeedBadge();
      controls.prepend(speedBtn);
    }

    if (!document.getElementById('aegistube-shot-btn')) {
      const shotBtn = this.createIconButton(
        'aegistube-shot-btn',
        'AegisTube: Capture PNG Screenshot',
        [
          'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z',
          'M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'
        ],
        () => this.captureScreenshot()
      );
      controls.prepend(shotBtn);
    }

    if (!document.getElementById('aegistube-pip-btn')) {
      const pipBtn = this.createIconButton(
        'aegistube-pip-btn',
        'AegisTube: Toggle Picture-in-Picture',
        [
          'M21 15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
          'M12 9h7v5h-7z'
        ],
        () => void this.togglePictureInPicture()
      );
      controls.prepend(pipBtn);
    }
  }

  private createIconButton(
    id: string,
    title: string,
    paths: string[],
    onClick: () => void
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.id = id;
    btn.className = 'ytp-button';
    btn.type = 'button';
    btn.title = title;
    btn.style.display = 'inline-flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    btn.style.verticalAlign = 'top';

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    for (const d of paths) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }

    btn.appendChild(svg);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  private handlePlayerWheel(e: WheelEvent): void {
    if (!this.settings.enabled || !this.settings.media.mouseWheelSpeedControl || !e.shiftKey) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    this.adjustSpeed(delta);
  }

  private installGlobalShortcuts(): void {
    if (this.initializedGlobalListeners) return;
    this.initializedGlobalListeners = true;

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (!this.settings.enabled) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === '[') {
        this.adjustSpeed(-0.25);
      } else if (e.key === ']') {
        this.adjustSpeed(0.25);
      } else if (e.key === '\\') {
        this.setPlaybackRate(1.0, true);
      }
    });
  }
}