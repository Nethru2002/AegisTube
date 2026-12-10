import { ExtensionSettings, SponsorCategory, TelemetryStats } from './types';

export const SPONSORBLOCK_API_BASE = 'https://sponsor.ajay.app/api';

export const STORAGE_KEYS = {
  SETTINGS: 'aegistube_settings_v1',
  STATS: 'aegistube_stats_v1'
} as const;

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
  autoSkipAds: true,
  accelerateUnskippableAds: true,
  adAccelerationRate: 16,
  sponsorBlockEnabled: true,
  showTimelineMarkers: true,
  showToastNotifications: true,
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
    gainBoost: 1.0
  },
  network: {
    coreRulesetEnabled: true,
    customBlockedDomains: []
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