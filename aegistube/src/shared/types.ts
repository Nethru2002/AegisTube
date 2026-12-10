export type SponsorCategory =
  | 'sponsor'
  | 'selfpromo'
  | 'interaction'
  | 'intro'
  | 'outro'
  | 'preview'
  | 'music_offtopic'
  | 'filler';

export type SponsorActionType = 'skip' | 'mute' | 'full';

export interface SponsorSegment {
  UUID: string;
  category: SponsorCategory;
  actionType: SponsorActionType;
  segment: [number, number];
  videoDuration: number;
  locked: number;
  votes: number;
  description: string;
}

export interface SponsorVideoRecord {
  videoID: string;
  hash: string;
  segments: SponsorSegment[];
}

export interface DistractionSettings {
  hideShorts: boolean;
  hideComments: boolean;
  hideRecommendations: boolean;
  zenHomepage: boolean;
}

export interface AudioSettings {
  normalizerEnabled: boolean;
  compressorThreshold: number;
  compressorRatio: number;
  gainBoost: number;
}

export interface NetworkSettings {
  coreRulesetEnabled: boolean;
  customBlockedDomains: string[];
}

export interface ExtensionSettings {
  enabled: boolean;
  adGuardEnabled: boolean;
  autoSkipAds: boolean;
  accelerateUnskippableAds: boolean;
  adAccelerationRate: number;
  sponsorBlockEnabled: boolean;
  showTimelineMarkers: boolean;
  showToastNotifications: boolean;
  enabledCategories: Record<SponsorCategory, boolean>;
  distraction: DistractionSettings;
  audio: AudioSettings;
  network: NetworkSettings;
}

export interface DailyStat {
  date: string;
  adsBlocked: number;
  sponsorsSkipped: number;
  secondsSaved: number;
}

export interface TelemetryStats {
  totalAdsBlocked: number;
  totalSponsorsSkipped: number;
  totalSecondsSaved: number;
  categoryCounts: Record<SponsorCategory, number>;
  dailyHistory: DailyStat[];
}

export interface TabSessionState {
  tabId: number;
  videoId: string | null;
  activeSegments: SponsorSegment[];
  adsBlockedInSession: number;
  sponsorsSkippedInSession: number;
}

export type RuntimeMessage =
  | { type: 'GET_SPONSOR_SEGMENTS'; videoId: string; categories: SponsorCategory[] }
  | { type: 'RECORD_AD_BLOCKED'; count: number; estimatedSeconds: number }
  | { type: 'RECORD_SPONSOR_SKIPPED'; category: SponsorCategory; secondsSaved: number }
  | { type: 'UPDATE_TAB_STATE'; videoId: string | null; segmentCount: number }
  | { type: 'SYNC_NETWORK_RULES'; settings: NetworkSettings }
  | { type: 'GET_TAB_STATE'; tabId: number }
  | { type: 'RESET_STATS' }
  | { type: 'CLEAR_CACHE' };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };