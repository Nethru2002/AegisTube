import { CATEGORY_META } from '@/shared/constants';
import {
  ExtensionSettings,
  RuntimeResponse,
  SponsorCategory,
  SponsorSegment
} from '@/shared/types';
import { ShadowHud } from './shadow-hud';

export class SponsorSkipEngine {
  private settings: ExtensionSettings;
  private readonly hud: ShadowHud;
  private currentVideoId: string | null = null;
  private segments: SponsorSegment[] = [];
  private skippedUUIDs = new Set<string>();
  private mutedBySegmentUUID: string | null = null;
  private boundVideo: HTMLVideoElement | null = null;
  private readonly onTimeUpdateBound: () => void;
  private readonly onLoadedMetadataBound: () => void;

  constructor(settings: ExtensionSettings, hud: ShadowHud) {
    this.settings = settings;
    this.hud = hud;
    this.onTimeUpdateBound = () => this.handleTimeUpdate();
    this.onLoadedMetadataBound = () => this.renderMarkers();
  }

  public updateSettings(settings: ExtensionSettings): void {
    const previousVideoId = this.currentVideoId;
    this.settings = settings;
    if (previousVideoId) {
      void this.loadVideo(previousVideoId);
    } else {
      this.hud.clearTimelineMarkers();
    }
  }

  public async loadVideo(videoId: string | null): Promise<void> {
    this.currentVideoId = videoId;
    this.segments = [];
    this.skippedUUIDs.clear();
    this.releaseMuteIfNeeded();
    this.hud.clearTimelineMarkers();

    if (!videoId || !this.settings.enabled || !this.settings.sponsorBlockEnabled) {
      return;
    }

    const categories = (Object.keys(this.settings.enabledCategories) as SponsorCategory[]).filter(
      (cat) => this.settings.enabledCategories[cat]
    );

    if (categories.length === 0) return;

    try {
      const response = (await chrome.runtime.sendMessage({
        type: 'GET_SPONSOR_SEGMENTS',
        videoId,
        categories
      })) as RuntimeResponse<SponsorSegment[]>;

      if (this.currentVideoId !== videoId || !response?.ok) {
        return;
      }

      this.segments = response.data;
      this.attachToVideoElement();
      this.renderMarkers();
    } catch {
    }
  }

  public attachToVideoElement(): void {
    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (this.boundVideo === video) return;

    if (this.boundVideo) {
      this.boundVideo.removeEventListener('timeupdate', this.onTimeUpdateBound);
      this.boundVideo.removeEventListener('loadedmetadata', this.onLoadedMetadataBound);
    }

    this.boundVideo = video;
    if (video) {
      video.addEventListener('timeupdate', this.onTimeUpdateBound);
      video.addEventListener('loadedmetadata', this.onLoadedMetadataBound);
    }
  }

  public renderMarkers(): void {
    const video = this.boundVideo ?? document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (!video || !Number.isFinite(video.duration)) return;

    this.hud.renderTimelineMarkers(
      this.segments,
      video.duration,
      this.settings.enabled && this.settings.sponsorBlockEnabled && this.settings.showTimelineMarkers
    );
  }

  public destroy(): void {
    if (this.boundVideo) {
      this.boundVideo.removeEventListener('timeupdate', this.onTimeUpdateBound);
      this.boundVideo.removeEventListener('loadedmetadata', this.onLoadedMetadataBound);
      this.boundVideo = null;
    }
    this.hud.clearTimelineMarkers();
  }

  private handleTimeUpdate(): void {
    if (!this.settings.enabled || !this.settings.sponsorBlockEnabled || !this.boundVideo) {
      return;
    }

    const player = document.querySelector<HTMLElement>('#movie_player');
    if (player?.classList.contains('ad-showing')) {
      return;
    }

    const currentTime = this.boundVideo.currentTime;

    if (this.mutedBySegmentUUID) {
      const activeMute = this.segments.find((s) => s.UUID === this.mutedBySegmentUUID);
      if (!activeMute || currentTime < activeMute.segment[0] || currentTime >= activeMute.segment[1]) {
        this.releaseMuteIfNeeded();
      }
    }

    for (const seg of this.segments) {
      if (seg.actionType === 'full') continue;
      const [start, end] = seg.segment;

      if (currentTime >= start && currentTime < end - 0.35) {
        if (seg.actionType === 'mute') {
          if (this.mutedBySegmentUUID !== seg.UUID) {
            this.mutedBySegmentUUID = seg.UUID;
            this.boundVideo.muted = true;
          }
          continue;
        }

        if (this.skippedUUIDs.has(seg.UUID)) continue;
        this.skippedUUIDs.add(seg.UUID);

        const returnTime = currentTime;
        const savedSeconds = Math.max(0, end - returnTime);
        this.boundVideo.currentTime = end;

        void chrome.runtime.sendMessage({
          type: 'RECORD_SPONSOR_SKIPPED',
          category: seg.category,
          secondsSaved: savedSeconds
        });

        if (this.settings.showToastNotifications) {
          const meta = CATEGORY_META[seg.category];
          this.hud.showToast(
            `Skipped ${meta?.label ?? seg.category} (${Math.round(savedSeconds)}s)`,
            meta?.color ?? '#22c55e',
            () => {
              if (this.boundVideo) {
                this.boundVideo.currentTime = returnTime;
              }
            }
          );
        }
        break;
      }
    }
  }

  private releaseMuteIfNeeded(): void {
    if (!this.mutedBySegmentUUID) return;
    this.mutedBySegmentUUID = null;
    if (this.boundVideo) {
      this.boundVideo.muted = false;
    }
  }
}