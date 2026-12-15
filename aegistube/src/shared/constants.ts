import { ExtensionSettings, QualityPreference, SponsorCategory, TelemetryStats } from './types';

export const SPONSORBLOCK_API_BASE = 'https://sponsor.ajay.app/api';

export const STORAGE_KEYS = {
  SETTINGS: 'aegistube_settings_v1',
  STATS: 'aegistube_stats_v1',
  SUBSCRIPTION_CACHE: 'aegistube_subscription_cache_v1'
} as const;

export const BRIDGE_CHANNELS = {
  CONFIG_SYNC: 'aegistube:config-sync',
  TELEMETRY_EVENT: 'aegistube:telemetry-event',
  CHANNEL_METADATA: 'aegistube:channel-metadata',
  PLAYER_BLOCKED: 'aegistube:player-blocked'
} as const;

export const QUALITY_RANK: readonly QualityPreference[] = [
  'highres',
  'hd2160',
  'hd1440',
  'hd1080',
  'hd720',
  'large',
  'medium',
  'small'
] as const;

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export const PRUNE_OBJECT_KEYS = [
  'adPlacements',
  'playerAds',
  'adSlots',
  'adBreakHeartbeatParams',
  'adBreakParams',
  'enforcementMessageViewModel',
  'adSafetyReason',
  'auxiliaryUi'
] as const;

export const PRUNE_RENDERER_KEYS = [
  'adSlotRenderer',
  'bannerPromoRenderer',
  'statementBannerRenderer',
  'inFeedAdLayoutRenderer',
  'displayAdRenderer',
  'promotedSparklesWebRenderer',
  'promotedVideoRenderer',
  'companionSlotRenderer',
  'actionCompanionAdRenderer',
  'playerLegacyDesktopWatchAdsRenderer',
  'searchPyvRenderer'
] as const;

export const CATEGORY_META: Record<
  SponsorCategory,
  { label: string; description: string; color: string }
> = {
  sponsor: {
    label: 'Paid Sponsor',
    description: 'Paid promotion, paid referrals, and direct advertisements',
    color: '#22c55e'
  },
  selfpromo: {
    label: 'Unpaid Self-Promo',
    description: 'Merchandise, Patreon, or personal channel plugs',
    color: '#eab308'
  },
  interaction: {
    label: 'Interaction Reminder',
    description: 'Subscribe, like, and notification bell reminders',
    color: '#ec4899'
  },
  intro: {
    label: 'Intro / Intermission',
    description: 'Opening animations and repetitive title sequences',
    color: '#06b6d4'
  },
  outro: {
    label: 'Endcards / Credits',
    description: 'Closing credits and endscreen overlays',
    color: '#3b82f6'
  },
  preview: {
    label: 'Preview / Recap',
    description: 'Quick recaps or previews of clips shown later',
    color: '#8b5cf6'
  },
  music_offtopic: {
    label: 'Non-Music Section',
    description: 'Speaking or skits inside music videos',
    color: '#f97316'
  },
  filler: {
    label: 'Filler Tangent',
    description: 'Tangential banter unrelated to the main topic',
    color: '#64748b'
  }
};

export const DEFAULT_SETTINGS: ExtensionSettings = {
  enabled: true,
  adGuardEnabled: true,
  jsonPrunerEnabled: true,
  ssaiStripperEnabled: true,
  proceduralCosmeticsEnabled: true,
  autoSkipAds: true,
  accelerateUnskippableAds: true,
  adAccelerationRate: 16,
  sponsorBlockEnabled: true,
  showTimelineMarkers: true,
  showToastNotifications: true,
  codecPreference: 'auto',
  sponsorBlockUserId: '',
  whitelistedChannels: {},
  enabledCategories: {
    sponsor: true,
    selfpromo: true,
    interaction: true,
    intro: false,
    outro: false,
    preview: false,
    music_offtopic: true,
    filler: false
  },
  distraction: {
    hideShorts: false,
    hideComments: false,
    hideRecommendations: false,
    zenHomepage: false
  },
  audio: {
    normalizerEnabled: false,
    compressorThreshold: -24,
    compressorRatio: 8,
    gainBoost: 1.0,
    eqEnabled: false,
    eqBands: [0, 0, 0, 0, 0]
  },
  media: {
    preferredQuality: 'auto',
    defaultPlaybackRate: 1.0,
    lockPlaybackRate: false,
    preventBackgroundPause: false,
    mouseWheelSpeedControl: false
  },
  network: {
    coreRulesetEnabled: true,
    customBlockedDomains: [],
    rawFilterRules: '',
    subscriptions: []
  },
  fallback: {
    enabled: false,
    provider: 'invidious',
    instanceUrl: 'https://yewtu.be',
    autoRedirectOnBlock: false
  },
  sync: {
    enabled: false,
    serverUrl: 'http://localhost:8080',
    syncId: '',
    passphrase: '',
    lastSyncedAt: 0
  }
};

export const DEFAULT_STATS: TelemetryStats = {
  totalAdsBlocked: 0,
  totalSponsorsSkipped: 0,
  totalSecondsSaved: 0,
  categoryCounts: {
    sponsor: 0,
    selfpromo: 0,
    interaction: 0,
    intro: 0,
    outro: 0,
    preview: 0,
    music_offtopic: 0,
    filler: 0
  },
  dailyHistory: []
};

export const AD_CONTAINER_SELECTORS = [
  'ytd-ad-slot-renderer',
  'ytd-banner-promo-renderer',
  'ytd-statement-banner-renderer',
  'ytd-in-feed-ad-layout-renderer',
  'ytd-display-ad-renderer',
  'ytd-promoted-sparkles-web-renderer',
  'ytd-promoted-video-renderer',
  'ytd-companion-slot-renderer',
  'ytd-action-companion-ad-renderer',
  '#masthead-ad',
  '#player-ads'
] as const;

export const SKIP_BUTTON_SELECTORS = [
  '.ytp-skip-ad-button',
  '.ytp-ad-skip-button',
  '.ytp-ad-skip-button-modern',
  'button.ytp-ad-skip-button-modern',
  '.ytp-ad-overlay-close-button'
] as const;