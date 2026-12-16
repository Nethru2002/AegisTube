import { extractVideoId } from '@/shared/youtube';

export interface PlayerTelemetrySnapshot {
  adState?: number;
  playerVideoId?: string;
  adformat?: string;
  adCpn?: string;
  el?: string;
  currentMediaDuration?: number;
  expectedMainDuration?: number;
  recentAdUrlSignal?: boolean;
}

interface ExtendedYouTubePlayer extends HTMLElement {
  getAdState?: () => number;
  getVideoData?: () => { video_id?: string };
  getVideoStats?: () => { adformat?: string; ad_cpn?: string; el?: string };
}

export function detectSsaiPlayerAnomaly(
  expectedVideoId: string | null,
  snapshot: PlayerTelemetrySnapshot
): boolean {
  if (snapshot.adState === 1) return true;
  if (snapshot.adformat && snapshot.adformat.length > 0) return true;
  if (snapshot.adCpn && snapshot.adCpn.length > 0) return true;
  if (snapshot.el === 'adunit') return true;
  if (
    expectedVideoId &&
    snapshot.playerVideoId &&
    snapshot.playerVideoId.length === 11 &&
    expectedVideoId !== snapshot.playerVideoId
  ) {
    return true;
  }
  if (
    snapshot.recentAdUrlSignal &&
    snapshot.expectedMainDuration &&
    snapshot.expectedMainDuration > 60 &&
    snapshot.currentMediaDuration &&
    snapshot.currentMediaDuration > 0 &&
    snapshot.currentMediaDuration < 120 &&
    Math.abs(snapshot.currentMediaDuration - snapshot.expectedMainDuration) > 5
  ) {
    return true;
  }
  return false;
}

export function hasAdPlaybackUrlParams(rawUrl: string): boolean {
  const lower = rawUrl.toLowerCase();
  if (!lower.includes('googlevideo.com/videoplayback')) {
    return false;
  }
  return (
    lower.includes('&oad=') ||
    lower.includes('?oad=') ||
    lower.includes('ctier=l') ||
    lower.includes('adformat=') ||
    lower.includes('ad_type=')
  );
}

export class SsaiHeuristicMonitor {
  private enabled = true;
  private timerId: number | null = null;
  private currentAdSignalActive = false;
  private lastAdUrlSignalAt = 0;
  private expectedMainDuration = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.setFlag(false);
    }
  }

  public setExpectedMainDuration(seconds: number): void {
    if (Number.isFinite(seconds) && seconds > 0) {
      this.expectedMainDuration = seconds;
    }
  }

  public start(): void {
    window.addEventListener('yt-navigate-finish', () => {
      this.lastAdUrlSignalAt = 0;
      this.expectedMainDuration = 0;
      this.setFlag(false);
    });

    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => {
      this.checkPlayerState();
    }, 400);
  }

  public notifyUrlSignal(rawUrl: string): void {
    if (!this.enabled) return;
    if (hasAdPlaybackUrlParams(rawUrl)) {
      this.lastAdUrlSignalAt = Date.now();
      this.checkPlayerState();
      window.setTimeout(() => this.checkPlayerState(), 120);
    }
  }

  private setFlag(active: boolean): void {
    if (this.currentAdSignalActive === active) return;
    this.currentAdSignalActive = active;
    document.documentElement.dataset.aegisSsaiAdActive = active ? '1' : '0';
  }

  private checkPlayerState(): void {
    if (!this.enabled) {
      this.setFlag(false);
      return;
    }

    const expectedVideoId = extractVideoId(window.location.href);
    if (!expectedVideoId) {
      this.setFlag(false);
      return;
    }

    const player = document.querySelector<ExtendedYouTubePlayer>('#movie_player');
    if (!player) {
      this.setFlag(false);
      return;
    }

    try {
      const adState = typeof player.getAdState === 'function' ? player.getAdState() : 0;
      const videoData = typeof player.getVideoData === 'function' ? player.getVideoData() : undefined;
      const stats = typeof player.getVideoStats === 'function' ? player.getVideoStats() : undefined;
      const videoEl = document.querySelector<HTMLVideoElement>('video.html5-main-video');
      const currentMediaDuration =
        videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : undefined;

      const anomaly = detectSsaiPlayerAnomaly(expectedVideoId, {
        adState,
        playerVideoId: videoData?.video_id,
        adformat: stats?.adformat,
        adCpn: stats?.ad_cpn,
        el: stats?.el,
        currentMediaDuration,
        expectedMainDuration: this.expectedMainDuration,
        recentAdUrlSignal: Date.now() - this.lastAdUrlSignalAt < 4000
      });

      this.setFlag(anomaly);
    } catch {
      this.setFlag(false);
    }
  }
}