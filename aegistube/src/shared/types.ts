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

export type SponsorVoteType = 0 | 1 | 20;

export type CodecPreference = 'auto' | 'vp9' | 'av1' | 'h264';

export type QualityPreference =
  | 'auto'
  | 'highres'
  | 'hd2160'
  | 'hd1440'
  | 'hd1080'
  | 'hd720'
  | 'large'
  | 'medium'
  | 'small';

export type FallbackProvider = 'invidious' | 'piped' | 'nocookie';

export interface FallbackSettings {
  enabled: boolean;
  provider: FallbackProvider;
  instanceUrl: string;
  autoRedirectOnBlock: boolean;
}

export interface MediaSettings {
  preferredQuality: QualityPreference;
  defaultPlaybackRate: number;
  lockPlaybackRate: boolean;
  preventBackgroundPause: boolean;
  mouseWheelSpeedControl: boolean;
}

export interface ChannelProfile {
  channelId: string;
  channelName: string;
  whitelisted: boolean;
  disableSponsorBlock: boolean;
  playbackRateOverride?: number;
}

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

export interface SponsorSubmissionPayload {
  videoId: string;
  startTime: number;
  endTime: number;
  category: SponsorCategory;
  actionType: SponsorActionType;
  videoDuration?: number;
  description?: string;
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
  eqEnabled: boolean;
  eqBands: [number, number, number, number, number];
}

export interface FilterSubscription {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  lastUpdatedAt: number;
  ruleCount: number;
}

export interface ProceduralRule {
  selector: string;
  mode: 'has-text' | 'xpath';
  pattern: string;
}

export interface ScriptletRule {
  name: string;
  args: string[];
}

export interface ContentFilterBundle {
  cosmeticSelectors: string[];
  cosmeticExceptions: string[];
  proceduralRules: ProceduralRule[];
  scriptlets: ScriptletRule[];
}

export interface FilterCompilerStats {
  totalLines: number;
  networkBlockRules: number;
  networkAllowRules: number;
  cosmeticRules: number;
  proceduralRules: number;
  scriptletRules: number;
  skippedLines: number;
}

export interface NetworkSettings {
  coreRulesetEnabled: boolean;
  customBlockedDomains: string[];
  rawFilterRules: string;
  subscriptions: FilterSubscription[];
}

export interface SyncSettings {
  enabled: boolean;
  serverUrl: string;
  syncId: string;
  passphrase: string;
  lastSyncedAt: number;
}

export interface ExtensionSettings {
  enabled: boolean;
  adGuardEnabled: boolean;
  jsonPrunerEnabled: boolean;
  ssaiStripperEnabled: boolean;
  proceduralCosmeticsEnabled: boolean;
  autoSkipAds: boolean;
  accelerateUnskippableAds: boolean;
  adAccelerationRate: number;
  sponsorBlockEnabled: boolean;
  showTimelineMarkers: boolean;
  showToastNotifications: boolean;
  codecPreference: CodecPreference;
  sponsorBlockUserId: string;
  whitelistedChannels: Record<string, ChannelProfile>;
  enabledCategories: Record<SponsorCategory, boolean>;
  distraction: DistractionSettings;
  audio: AudioSettings;
  media: MediaSettings;
  network: NetworkSettings;
  fallback: FallbackSettings;
  sync: SyncSettings;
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
  channelId: string | null;
  channelName: string | null;
  activeSegments: SponsorSegment[];
  adsBlockedInSession: number;
  sponsorsSkippedInSession: number;
}

export interface MainWorldConfigPayload {
  enabled: boolean;
  adGuardEnabled: boolean;
  jsonPrunerEnabled: boolean;
  ssaiStripperEnabled: boolean;
  codecPreference: CodecPreference;
  preferredQuality: QualityPreference;
  preventBackgroundPause: boolean;
  scriptlets: ScriptletRule[];
}

export type RuntimeMessage =
  | { type: 'GET_SPONSOR_SEGMENTS'; videoId: string; categories: SponsorCategory[] }
  | { type: 'ENSURE_SPONSOR_USER_ID' }
  | { type: 'SUBMIT_SPONSOR_SEGMENT'; payload: SponsorSubmissionPayload }
  | { type: 'VOTE_SPONSOR_SEGMENT'; uuid: string; voteType: SponsorVoteType; videoId?: string }
  | { type: 'PING_SPONSOR_VIEW'; uuid: string }
  | { type: 'RECORD_AD_BLOCKED'; count: number; estimatedSeconds: number }
  | { type: 'RECORD_SPONSOR_SKIPPED'; category: SponsorCategory; secondsSaved: number }
  | { type: 'UPDATE_TAB_STATE'; videoId: string | null; segmentCount: number }
  | { type: 'UPDATE_CHANNEL_CONTEXT'; channelId: string | null; channelName: string | null }
  | { type: 'TOGGLE_CHANNEL_WHITELIST'; channelId: string; channelName: string }
  | { type: 'UPDATE_CHANNEL_PROFILE'; profile: ChannelProfile }
  | { type: 'SYNC_NETWORK_RULES'; settings: NetworkSettings }
  | { type: 'COMPILE_FILTER_LIST'; rawFilterRules: string; customBlockedDomains: string[] }
  | { type: 'REFRESH_SUBSCRIPTIONS' }
  | { type: 'GET_CONTENT_FILTER_BUNDLE' }
  | { type: 'PUSH_E2EE_SYNC' }
  | { type: 'PULL_E2EE_SYNC' }
  | { type: 'GET_TAB_STATE'; tabId: number }
  | { type: 'RESET_STATS' }
  | { type: 'CLEAR_CACHE' };

export type RuntimeResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };