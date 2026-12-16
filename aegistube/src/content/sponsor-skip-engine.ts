import { CATEGORY_META } from '@/shared/constants';
import { t } from '@/shared/i18n';
import {
  ExtensionSettings,
  RuntimeResponse,
  SponsorCategory,
  SponsorSegment,
  SponsorSubmissionPayload,
  SponsorVoteType
} from '@/shared/types';
import { ShadowHud } from './shadow-hud';

export class SponsorSkipEngine {
  private settings: ExtensionSettings;
  private readonly hud: ShadowHud;
  private currentVideoId: string | null = null;
  private segments: SponsorSegment[] = [];
  private skippedUUIDs = new Set<string>();
  private pingedUUIDs = new Set<string>();
  private channelDisabled = false;
  private mutedBySegmentUUID: string | null = null;
  private boundVideo: HTMLVideoElement | null = null;
  private readonly onTimeUpdateBound: () => void;
  private readonly onLoadedMetadataBound: () => void;

  constructor(settings: ExtensionSettings, hud: ShadowHud) {
    this.settings = settings;
    this.hud = hud;
    this.onTimeUpdateBound = () => this.handleTimeUpdate();
    this.onLoadedMetadataBound = () => this.renderMarkers();

    this.hud.bindComposerCallbacks({
      getVideoId: () => this.currentVideoId,
      getCurrentTime: () => this.getCurrentVideoElement()?.currentTime ?? 0,
      getDuration: () => this.getCurrentVideoElement()?.duration ?? 0,
      getSegments: () => this.segments,
      seekTo: (time) => {
        const video = this.getCurrentVideoElement();
        if (video) {
          video.currentTime = time;
        }
      },
      onSubmit: (payload) => this.submitSegment(payload),
      onVote: (uuid, voteType) => this.voteSegment(uuid, voteType)
    });
  }

  public setChannelDisabled(disabled: boolean): void {
    if (this.channelDisabled === disabled) return;
    this.channelDisabled = disabled;
    if (disabled) {
      this.releaseMuteIfNeeded();
      this.hud.clearTimelineMarkers();
    } else if (this.currentVideoId) {
      void this.loadVideo(this.currentVideoId);
    }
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
    this.pingedUUIDs.clear();
    this.releaseMuteIfNeeded();
    this.hud.clearTimelineMarkers();

    if (!videoId || !this.settings.enabled || !this.settings.sponsorBlockEnabled || this.channelDisabled) {
      this.hud.refreshComposerIfOpen();
      return;
    }

    const categories = (Object.keys(this.settings.enabledCategories) as SponsorCategory[]).filter(
      (cat) => this.settings.enabledCategories[cat]
    );

    if (categories.length === 0) {
      this.hud.refreshComposerIfOpen();
      return;
    }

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
      this.hud.refreshComposerIfOpen();
    } catch {
    }
  }

  public async submitSegment(payload: SponsorSubmissionPayload): Promise<void> {
    const response = (await chrome.runtime.sendMessage({
      type: 'SUBMIT_SPONSOR_SEGMENT',
      payload
    })) as RuntimeResponse<SponsorSegment[]>;

    if (!response?.ok) {
      throw new Error(response?.error || 'Submission failed');
    }

    if (this.currentVideoId === payload.videoId) {
      await this.loadVideo(payload.videoId);
    }
  }

  public async voteSegment(uuid: string, voteType: SponsorVoteType): Promise<void> {
    const response = (await chrome.runtime.sendMessage({
      type: 'VOTE_SPONSOR_SEGMENT',
      uuid,
      voteType,
      videoId: this.currentVideoId ?? undefined
    })) as RuntimeResponse<null>;

    if (!response?.ok) {
      throw new Error(response?.error || 'Vote failed');
    }

    if (voteType === 0 && this.currentVideoId) {
      await this.loadVideo(this.currentVideoId);
    }
  }

  public attachToVideoElement(): void {
    this.hud.ensurePlayerButton();
    const video = this.getCurrentVideoElement();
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
    const video = this.boundVideo ?? this.getCurrentVideoElement();
    if (!video || !Number.isFinite(video.duration)) return;

    this.hud.renderTimelineMarkers(
      this.segments,
      video.duration,
      this.settings.enabled &&
        this.settings.sponsorBlockEnabled &&
        this.settings.showTimelineMarkers &&
        !this.channelDisabled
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

  private getCurrentVideoElement(): HTMLVideoElement | null {
    return document.querySelector<HTMLVideoElement>('video.html5-main-video');
  }

  private handleTimeUpdate(): void {
    if (
      !this.settings.enabled ||
      !this.settings.sponsorBlockEnabled ||
      this.channelDisabled ||
      !this.boundVideo
    ) {
      return;
    }

    const player = document.querySelector<HTMLElement>('#movie_player');
    const isSsaiAdActive = document.documentElement.dataset.aegisSsaiAdActive === '1';
    if (
      player?.classList.contains('ad-showing') ||
      player?.classList.contains('ad-interrupting') ||
      isSsaiAdActive
    ) {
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

        if (!this.pingedUUIDs.has(seg.UUID)) {
          this.pingedUUIDs.add(seg.UUID);
          void chrome.runtime.sendMessage({
            type: 'PING_SPONSOR_VIEW',
            uuid: seg.UUID
          });
        }

        void chrome.runtime.sendMessage({
          type: 'RECORD_SPONSOR_SKIPPED',
          category: seg.category,
          secondsSaved: savedSeconds
        });

        if (this.settings.showToastNotifications) {
          const meta = CATEGORY_META[seg.category];
          const label = meta?.label ?? seg.category;
          const secondsStr = String(Math.round(savedSeconds));
          this.hud.showToast(
            t('hudSkippedToast', 'Skipped $1 ($2s)', [label, secondsStr]),
            meta?.color ?? '#22c55e',
            {
              onUndo: () => {
                if (this.boundVideo) {
                  this.boundVideo.currentTime = returnTime;
                }
              },
              onUpvote: () => this.voteSegment(seg.UUID, 1),
              onDownvote: () => this.voteSegment(seg.UUID, 0)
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