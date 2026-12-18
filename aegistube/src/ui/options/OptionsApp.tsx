import { useEffect, useState } from 'react';
import {
  Activity,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FastForward,
  FileCode2,
  Film,
  Globe,
  KeyRound,
  LayoutGrid,
  Lock,
  Network,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Trash2,
  Upload,
  Users,
  Volume2
} from 'lucide-react';
import { CATEGORY_META, EQ_FREQUENCIES } from '@/shared/constants';
import { t } from '@/shared/i18n';
import { mergeSettings } from '@/shared/storage';
import {
  ChannelProfile,
  CodecPreference,
  ExtensionSettings,
  FallbackProvider,
  FilterCompilerStats,
  QualityPreference,
  SponsorCategory
} from '@/shared/types';
import { formatDuration } from '@/shared/youtube';
import { StatCard } from '@/ui/components/StatCard';
import { ToggleSwitch } from '@/ui/components/ToggleSwitch';
import { useAppStore } from '@/ui/store/useAppStore';

type TabKey =
  | 'overview'
  | 'sponsorblock'
  | 'channels'
  | 'media'
  | 'network'
  | 'sync'
  | 'focus'
  | 'audio';

const EQ_PRESETS: Record<string, [number, number, number, number, number]> = {
  Flat: [0, 0, 0, 0, 0],
  'Vocal Clarity': [-3, -1, 4, 5, 2],
  'Bass Boost': [7, 4, 0, 1, 2],
  Podcast: [-4, 1, 5, 4, 1],
  Cinema: [5, 2, -1, 3, 5]
};

const SAMPLE_FILTER_LIST = [
  '! AegisTube YouTube Hardening Rules',
  '||youtube.com/api/stats/qoe*$ping,xhr',
  '||youtube.com/youtubei/v1/log_event*$xhr',
  '@@||youtube.com/api/stats/watchtime*$xhr',
  'youtube.com##ytd-merch-shelf-renderer',
  'youtube.com##ytd-ticket-shelf-renderer'
].join('\n');

function generateRandomSyncId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `aegis-${hex}`;
}

async function requestOptionalHostPermissions(rawUrls: string[]): Promise<void> {
  try {
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) return;
    const originSet = new Set<string>();
    for (const rawUrl of rawUrls) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          originSet.add(`${parsed.origin}/*`);
        }
      } catch {
      }
    }
    const origins = Array.from(originSet);
    if (origins.length === 0) return;
    await chrome.permissions.request({ origins });
  } catch {
  }
}

export function OptionsApp() {
  const {
    settings,
    stats,
    initialized,
    init,
    updateSettings,
    toggleCategory,
    updateChannelProfile,
    removeChannelProfile,
    regenerateSponsorUserId,
    compileFilterRules,
    addSubscription,
    toggleSubscription,
    removeSubscription,
    refreshSubscriptions,
    pushE2eeSync,
    pullE2eeSync,
    resetStats,
    clearCache
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [domainInput, setDomainInput] = useState('');
  const [rawRulesDraft, setRawRulesDraft] = useState('');
  const [compilerStats, setCompilerStats] = useState<FilterCompilerStats | null>(null);
  const [subNameInput, setSubNameInput] = useState('');
  const [subUrlInput, setSubUrlInput] = useState('');
  const [isRefreshingSubs, setIsRefreshingSubs] = useState(false);
  const [channelIdInput, setChannelIdInput] = useState('');
  const [channelNameInput, setChannelNameInput] = useState('');
  const [userIdDraft, setUserIdDraft] = useState('');
  const [showUserId, setShowUserId] = useState(false);
  const [syncServerDraft, setSyncServerDraft] = useState('');
  const [syncIdDraft, setSyncIdDraft] = useState('');
  const [syncPassphraseDraft, setSyncPassphraseDraft] = useState('');
  const [showSyncPassphrase, setShowSyncPassphrase] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ text: string; isError?: boolean } | null>(
    null
  );

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void init().then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup?.();
  }, [init]);

  useEffect(() => {
    setUserIdDraft(settings.sponsorBlockUserId);
    setRawRulesDraft(settings.network.rawFilterRules);
    setSyncServerDraft(settings.sync.serverUrl);
    setSyncIdDraft(settings.sync.syncId);
    setSyncPassphraseDraft(settings.sync.passphrase);
  }, [
    settings.sponsorBlockUserId,
    settings.network.rawFilterRules,
    settings.sync.serverUrl,
    settings.sync.syncId,
    settings.sync.passphrase
  ]);

  useEffect(() => {
    if (!initialized || activeTab !== 'network') return;
    let cancelled = false;
    void compileFilterRules(rawRulesDraft, settings.network.customBlockedDomains)
      .then((res) => {
        if (!cancelled) {
          setCompilerStats(res);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialized, activeTab, rawRulesDraft, settings.network.customBlockedDomains, compileFilterRules]);

  const notify = (text: string, isError = false) => {
    setStatusBanner({ text, isError });
    window.setTimeout(() => setStatusBanner(null), 3500);
  };

  const handleAddDomain = () => {
    const clean = domainInput.trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(clean)) {
      notify(t('msgInvalidDomain', 'Enter a valid domain such as ads.example.com'), true);
      return;
    }
    if (settings.network.customBlockedDomains.includes(clean)) {
      setDomainInput('');
      return;
    }
    void updateSettings((draft) => {
      draft.network.customBlockedDomains.push(clean);
      return draft;
    });
    setDomainInput('');
    notify(t('msgDomainAdded', 'Added $1 to dynamic ruleset', [clean]));
  };

  const handleCompileAndSaveFilters = async () => {
    try {
      const compiled = await compileFilterRules(
        rawRulesDraft,
        settings.network.customBlockedDomains
      );
      setCompilerStats(compiled);
      await updateSettings((draft) => {
        draft.network.rawFilterRules = rawRulesDraft;
        return draft;
      });
      notify(
        `${t('diagBlock', 'Block: $1', [String(compiled.networkBlockRules)])} | ${t(
          'diagAllow',
          'Allow: $1',
          [String(compiled.networkAllowRules)]
        )} | ${t('diagCosmetic', 'Cosmetic: $1', [String(compiled.cosmeticRules)])}`
      );
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to compile filter list', true);
    }
  };

  const handleAddSubscription = async () => {
    const cleanUrl = subUrlInput.trim();
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        notify(t('msgInvalidSubUrl', 'Enter a valid http/https subscription URL'), true);
        return;
      }
    } catch {
      notify(t('msgInvalidSubUrl', 'Enter a valid http/https subscription URL'), true);
      return;
    }

    await requestOptionalHostPermissions([cleanUrl]);
    await addSubscription(subNameInput.trim(), cleanUrl);
    setSubNameInput('');
    setSubUrlInput('');
    notify(t('msgSubAdded', 'Added filter subscription. Click Sync All Lists to fetch rules.'));
  };

  const handleRefreshSubscriptions = async () => {
    setIsRefreshingSubs(true);
    try {
      const enabledUrls = settings.network.subscriptions
        .filter((s) => s.enabled)
        .map((s) => s.url);
      await requestOptionalHostPermissions(enabledUrls);
      const updated = await refreshSubscriptions();
      const activeCount = String(updated.filter((s) => s.enabled).length);
      notify(t('msgSubRefreshed', 'Updated $1 active subscription(s)', [activeCount]));
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to refresh subscriptions', true);
    } finally {
      setIsRefreshingSubs(false);
    }
  };

  const handleAddChannel = () => {
    const rawId = channelIdInput.trim();
    if (!rawId || (!rawId.startsWith('UC') && !rawId.startsWith('@'))) {
      notify(
        t('msgInvalidChannel', 'Enter a valid Channel ID (UC...) or handle (@username)'),
        true
      );
      return;
    }
    const normalizedId = rawId.startsWith('@') ? rawId.toLowerCase() : rawId;
    const profile: ChannelProfile = {
      channelId: normalizedId,
      channelName: channelNameInput.trim() || rawId,
      whitelisted: true,
      disableSponsorBlock: true
    };
    void updateChannelProfile(profile);
    setChannelIdInput('');
    setChannelNameInput('');
    notify(t('msgChannelAdded', 'Added channel rule for $1', [profile.channelName]));
  };

  const handleSaveUserId = () => {
    const trimmed = userIdDraft.trim();
    if (trimmed.length < 30) {
      notify(
        t('msgUserIdShort', 'SponsorBlock UserID must be at least 30 characters long'),
        true
      );
      return;
    }
    void updateSettings((draft) => {
      draft.sponsorBlockUserId = trimmed;
      return draft;
    });
    notify(t('msgUserIdSaved', 'SponsorBlock contributor UserID updated'));
  };

  const handleCopyUserId = async () => {
    if (!settings.sponsorBlockUserId) return;
    await navigator.clipboard.writeText(settings.sponsorBlockUserId);
    notify(t('msgUserIdCopied', 'Private UserID copied to clipboard'));
  };

  const handleSaveSyncConfig = async () => {
    const targetUrl = syncServerDraft.trim() || 'http://localhost:8080';
    await requestOptionalHostPermissions([targetUrl]);
    await updateSettings((draft) => {
      draft.sync.serverUrl = targetUrl;
      draft.sync.syncId = syncIdDraft.trim();
      draft.sync.passphrase = syncPassphraseDraft;
      return draft;
    });
    notify(t('msgSyncSaved', 'Sync credentials saved locally'));
  };

  const handlePushSync = async () => {
    setIsSyncing(true);
    try {
      await handleSaveSyncConfig();
      await pushE2eeSync();
      notify(t('msgSyncPushed', 'Encrypted profile pushed to sync server'));
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Sync push failed', true);
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullSync = async () => {
    setIsSyncing(true);
    try {
      await handleSaveSyncConfig();
      await pullE2eeSync();
      notify(t('msgSyncPulled', 'Encrypted profile pulled and decrypted successfully'));
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Sync pull failed', true);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'aegistube-config.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          notify(t('msgInvalidJson', 'Invalid JSON configuration file'), true);
          return;
        }
        const normalized = mergeSettings(parsed as Partial<ExtensionSettings>);
        void updateSettings(() => normalized);
        notify(t('msgConfigImported', 'Configuration imported successfully'));
      } catch {
        notify(t('msgInvalidJson', 'Invalid JSON configuration file'), true);
      }
    };
    reader.readAsText(file);
  };

  if (!initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        {t('studioLoading', 'Loading Control Studio...')}
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Activity }> = [
    { key: 'overview', label: t('tabTelemetry', 'Telemetry'), icon: Activity },
    { key: 'sponsorblock', label: t('tabSponsorBlock', 'SponsorBlock'), icon: FastForward },
    { key: 'channels', label: t('tabChannels', 'Channels'), icon: Users },
    { key: 'media', label: t('tabMedia', 'Media Engine'), icon: Film },
    { key: 'network', label: t('tabNetwork', 'Network Rules'), icon: Network },
    { key: 'sync', label: t('tabSync', 'Cloud Sync'), icon: Cloud },
    { key: 'focus', label: t('tabFocus', 'Zen Layout'), icon: LayoutGrid },
    { key: 'audio', label: t('tabAudio', 'Audio DSP'), icon: Volume2 }
  ];

  const maxDaily = Math.max(
    1,
    ...stats.dailyHistory.map((d) => d.adsBlocked + d.sponsorsSkipped)
  );

  const channelProfiles = Object.values(settings.whitelistedChannels);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                {t('studioTitle', 'AegisTube Control Studio')}
              </h1>
              <p className="text-sm text-slate-400">
                {t(
                  'studioSubtitle',
                  'Manifest V3 Filtering, k-Anonymity Sponsor Skipping & Audio Normalization'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-700"
            >
              <Download className="h-4 w-4" />
              {t('btnExportConfig', 'Export Config')}
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-700">
              <Upload className="h-4 w-4" />
              {t('btnImportConfig', 'Import Config')}
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => handleImport(e.target.files?.[0])}
              />
            </label>
          </div>
        </header>

        {statusBanner && (
          <div
            className={`mb-6 rounded-xl border px-4 py-2.5 text-sm ${
              statusBanner.isError
                ? 'border-rose-500/40 bg-rose-950/40 text-rose-300'
                : 'border-sky-500/30 bg-sky-950/40 text-sky-300'
            }`}
          >
            {statusBanner.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
          <nav className="flex flex-col gap-1.5">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-left text-sm font-medium transition ${
                    active
                      ? 'border-sky-500/30 bg-sky-500/15 text-sky-400'
                      : 'border-transparent text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <main className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-6">
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <StatCard
                    title={t('statTotalAds', 'Total Ads Neutralized')}
                    value={stats.totalAdsBlocked}
                    icon={<Shield className="h-4 w-4" />}
                  />
                  <StatCard
                    title={t('statTotalSponsors', 'Total Sponsors Skipped')}
                    value={stats.totalSponsorsSkipped}
                    icon={<FastForward className="h-4 w-4" />}
                    accentClass="text-emerald-400"
                  />
                  <StatCard
                    title={t('statCumulativeSaved', 'Cumulative Time Saved')}
                    value={formatDuration(stats.totalSecondsSaved)}
                    icon={<Activity className="h-4 w-4" />}
                    accentClass="text-violet-400"
                  />
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <h2 className="mb-4 text-sm font-semibold text-slate-200">
                    {t('chartTitle', '30-Day Activity Distribution')}
                  </h2>
                  {stats.dailyHistory.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      {t(
                        'chartEmpty',
                        'No activity recorded yet. Watch videos on YouTube to populate analytics.'
                      )}
                    </p>
                  ) : (
                    <div className="flex h-36 items-end gap-2">
                      {stats.dailyHistory.map((day) => {
                        const total = day.adsBlocked + day.sponsorsSkipped;
                        const barPx = Math.max(8, Math.round((total / maxDaily) * 112));
                        return (
                          <div
                            key={day.date}
                            className="group relative flex h-full flex-1 flex-col items-center justify-end"
                            title={`${day.date}: ${day.adsBlocked} ads, ${day.sponsorsSkipped} skips`}
                          >
                            <div
                              style={{ height: `${barPx}px` }}
                              className="w-full max-w-7 rounded-t-md bg-linear-to-t from-sky-600 to-cyan-400 transition-all group-hover:brightness-125"
                            />
                            <span className="mt-1.5 text-[10px] text-slate-500">
                              {day.date.slice(5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      void clearCache();
                      notify(t('msgCachePurged', 'SponsorBlock cache purged'));
                    }}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium hover:bg-slate-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('btnFlushCache', 'Flush Segment Cache')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void resetStats();
                      notify(t('msgStatsReset', 'Telemetry counters reset'));
                    }}
                    className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-950/40 px-4 py-2 text-xs font-medium text-rose-300 hover:bg-rose-950/70"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t('btnResetTelemetry', 'Reset Telemetry')}
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'sponsorblock' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ToggleSwitch
                    label={t('sbTimelineMarkersLabel', 'Timeline Segment Markers')}
                    description={t(
                      'sbTimelineMarkersDesc',
                      'Render color-coded markers on YouTube seek bar'
                    )}
                    checked={settings.showTimelineMarkers}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.showTimelineMarkers = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label={t('sbSkipToastsLabel', 'Skip Toast Notifications')}
                    description={t(
                      'sbSkipToastsDesc',
                      'Show Shadow DOM notification with Undo & Vote triggers'
                    )}
                    checked={settings.showToastNotifications}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.showToastNotifications = val;
                        return draft;
                      })
                    }
                  />
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <KeyRound className="h-4 w-4 text-sky-400" />
                    {t('sbIdentityTitle', 'SponsorBlock Contributor Identity (Private UserID)')}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {t(
                      'sbIdentityDesc',
                      'Used when submitting or voting on segments. Keep this secret to preserve your contributor reputation across devices.'
                    )}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <div className="relative flex-1 min-w-60">
                      <input
                        type={showUserId ? 'text' : 'password'}
                        value={userIdDraft}
                        onChange={(e) => setUserIdDraft(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pr-10 pl-3.5 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowUserId(!showUserId)}
                        className="absolute top-2 right-2.5 text-slate-400 hover:text-slate-200"
                      >
                        {showUserId ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyUserId()}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium hover:bg-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {t('btnCopy', 'Copy')}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveUserId}
                      className="rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      {t('btnSaveId', 'Save ID')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void regenerateSponsorUserId();
                        notify(t('msgUserIdRegen', 'Generated new cryptographic SponsorBlock UserID'));
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium hover:bg-slate-700"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {t('btnRegenerate', 'Regenerate')}
                    </button>
                  </div>
                </div>

                <h3 className="pt-1 text-sm font-semibold text-slate-200">
                  {t('sbActiveCategories', 'Active Segment Categories')}
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {(Object.keys(CATEGORY_META) as SponsorCategory[]).map((cat) => {
                    const meta = CATEGORY_META[cat];
                    return (
                      <div key={cat} className="relative">
                        <span
                          style={{ backgroundColor: meta.color }}
                          className="absolute top-4 left-3.5 h-2.5 w-2.5 rounded-full"
                        />
                        <div className="pl-3">
                          <ToggleSwitch
                            label={`${meta.label} (${stats.categoryCounts[cat] ?? 0})`}
                            description={meta.description}
                            checked={settings.enabledCategories[cat]}
                            onChange={() => void toggleCategory(cat)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'channels' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <h2 className="text-sm font-semibold text-slate-200">
                    {t('chAddTitle', 'Add Channel Exception / Override')}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    {t(
                      'chAddDesc',
                      'Support specific creators by allowing ads or setting custom playback defaults. You can also whitelist directly from the popup while watching any video.'
                    )}
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <input
                      type="text"
                      value={channelIdInput}
                      onChange={(e) => setChannelIdInput(e.target.value)}
                      placeholder={t('chPlaceholderId', 'Channel ID (UC...) or @handle')}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={channelNameInput}
                      onChange={(e) => setChannelNameInput(e.target.value)}
                      placeholder={t('chPlaceholderName', 'Display Name (optional)')}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddChannel}
                      className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      {t('btnAddChannel', 'Add Channel')}
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-200">
                    {t('chConfiguredCount', 'Configured Channels ($1)', [
                      String(channelProfiles.length)
                    ])}
                  </h3>

                  {channelProfiles.length === 0 ? (
                    <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 py-8 text-center text-sm text-slate-500">
                      {t('chEmpty', 'No channels whitelisted yet.')}
                    </div>
                  ) : (
                    channelProfiles.map((profile) => (
                      <div
                        key={profile.channelId}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-100">
                            {profile.channelName}
                          </div>
                          <div className="font-mono text-xs text-slate-500">
                            {profile.channelId}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                            <input
                              type="checkbox"
                              checked={profile.whitelisted}
                              onChange={(e) =>
                                void updateChannelProfile({
                                  ...profile,
                                  whitelisted: e.target.checked
                                })
                              }
                              className="accent-sky-500"
                            />
                            {t('chAllowAds', 'Allow Ads')}
                          </label>

                          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                            <input
                              type="checkbox"
                              checked={profile.disableSponsorBlock}
                              onChange={(e) =>
                                void updateChannelProfile({
                                  ...profile,
                                  disableSponsorBlock: e.target.checked
                                })
                              }
                              className="accent-sky-500"
                            />
                            {t('chDisableSb', 'Disable SponsorBlock')}
                          </label>

                          <select
                            value={profile.playbackRateOverride ?? ''}
                            onChange={(e) => {
                              const val = e.target.value ? Number(e.target.value) : undefined;
                              void updateChannelProfile({
                                ...profile,
                                playbackRateOverride: val
                              });
                            }}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                          >
                            <option value="">{t('chSpeedDefault', 'Speed: Default')}</option>
                            <option value="1">1.0x</option>
                            <option value="1.25">1.25x</option>
                            <option value="1.5">1.5x</option>
                            <option value="1.75">1.75x</option>
                            <option value="2">2.0x</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => void removeChannelProfile(profile.channelId)}
                            className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-1.5 text-rose-300 hover:bg-rose-950/60"
                            title={t('chRemoveTitle', 'Remove channel rule')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeTab === 'media' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-200">
                      {t('mediaQualityTitle', 'Preferred Video Quality')}
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {t('mediaQualityDesc', 'Automatically locks resolution when a video loads')}
                    </p>
                    <select
                      value={settings.media.preferredQuality}
                      onChange={(e) =>
                        void updateSettings((draft) => {
                          draft.media.preferredQuality = e.target.value as QualityPreference;
                          return draft;
                        })
                      }
                      className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="auto">{t('qualityAuto', 'YouTube Auto')}</option>
                      <option value="highres">
                        {t('qualityHighres', 'Highest Available (8K / 4K)')}
                      </option>
                      <option value="hd2160">{t('quality2160', '4K (2160p)')}</option>
                      <option value="hd1440">{t('quality1440', '1440p QHD')}</option>
                      <option value="hd1080">{t('quality1080', '1080p HD')}</option>
                      <option value="hd720">{t('quality720', '720p HD')}</option>
                      <option value="large">{t('quality480', '480p')}</option>
                      <option value="medium">{t('quality360', '360p')}</option>
                      <option value="small">{t('quality240', '240p')}</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-200">
                      {t('mediaCodecTitle', 'Video Codec Preference')}
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {t(
                        'mediaCodecDesc',
                        'Filter MediaSource codec negotiation at stream startup'
                      )}
                    </p>
                    <select
                      value={settings.codecPreference}
                      onChange={(e) =>
                        void updateSettings((draft) => {
                          draft.codecPreference = e.target.value as CodecPreference;
                          return draft;
                        })
                      }
                      className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="auto">{t('codecAuto', 'Auto (Browser Default)')}</option>
                      <option value="vp9">
                        {t('codecVp9', 'VP9 (Balanced 4K / Hardware Decode)')}
                      </option>
                      <option value="av1">{t('codecAv1', 'AV1 (Modern High Efficiency)')}</option>
                      <option value="h264">
                        {t('codecH264', 'H.264 (Maximum Compatibility / Low CPU)')}
                      </option>
                    </select>
                  </label>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">
                      {t('mediaSpeedLabel', 'Default Playback Speed ($1x)', [
                        settings.media.defaultPlaybackRate.toFixed(2)
                      ])}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings((draft) => {
                          draft.media.defaultPlaybackRate = 1.0;
                          return draft;
                        })
                      }
                      className="text-xs text-sky-400 hover:text-sky-300"
                    >
                      {t('btnResetSpeed', 'Reset 1.0x')}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={4.0}
                    step={0.25}
                    value={settings.media.defaultPlaybackRate}
                    onChange={(e) =>
                      void updateSettings((draft) => {
                        draft.media.defaultPlaybackRate = Number(e.target.value);
                        return draft;
                      })
                    }
                    className="mt-2.5 w-full accent-sky-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ToggleSwitch
                    label={t('mediaLockRateLabel', 'Lock Playback Rate')}
                    description={t(
                      'mediaLockRateDesc',
                      'Re-apply default speed whenever YouTube resets rate'
                    )}
                    checked={settings.media.lockPlaybackRate}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.media.lockPlaybackRate = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label={t('mediaWheelLabel', 'Shift + Wheel Speed Scrubbing')}
                    description={t(
                      'mediaWheelDesc',
                      'Hold Shift and scroll over the player to adjust speed by 0.1x'
                    )}
                    checked={settings.media.mouseWheelSpeedControl}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.media.mouseWheelSpeedControl = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label={t('mediaBgPauseLabel', 'Prevent Background Tab Pause')}
                    description={t(
                      'mediaBgPauseDesc',
                      'Spoof visibilityState so playlists keep playing in background tabs'
                    )}
                    checked={settings.media.preventBackgroundPause}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.media.preventBackgroundPause = val;
                        return draft;
                      })
                    }
                  />
                </div>

                <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <ExternalLink className="h-4 w-4 text-sky-400" />
                    {t('fbTitle', 'Alternative Frontend Fallback (Invidious / Piped / Embed)')}
                  </div>
                  <p className="text-xs text-slate-400">
                    {t(
                      'fbDesc',
                      'When YouTube blocks playback due to age-gates, region locks, or enforcement screens, open the video in an alternative frontend.'
                    )}
                  </p>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <ToggleSwitch
                      label={t('fbEnableLabel', 'Enable Fallback Recovery')}
                      description={t(
                        'fbEnableDesc',
                        'Offer fallback routing when playback is blocked'
                      )}
                      checked={settings.fallback.enabled}
                      onChange={(val) =>
                        void updateSettings((draft) => {
                          draft.fallback.enabled = val;
                          return draft;
                        })
                      }
                    />
                    <ToggleSwitch
                      label={t('fbAutoRedirectLabel', 'Auto-Redirect Immediately')}
                      description={t(
                        'fbAutoRedirectDesc',
                        'Redirect automatically instead of showing confirmation toast'
                      )}
                      checked={settings.fallback.autoRedirectOnBlock}
                      disabled={!settings.fallback.enabled}
                      onChange={(val) =>
                        void updateSettings((draft) => {
                          draft.fallback.autoRedirectOnBlock = val;
                          return draft;
                        })
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-300">
                        {t('fbProviderLabel', 'Provider')}
                      </span>
                      <select
                        value={settings.fallback.provider}
                        onChange={(e) => {
                          const nextProvider = e.target.value as FallbackProvider;
                          void updateSettings((draft) => {
                            draft.fallback.provider = nextProvider;
                            if (nextProvider === 'invidious') {
                              draft.fallback.instanceUrl = 'https://yewtu.be';
                            } else if (nextProvider === 'piped') {
                              draft.fallback.instanceUrl = 'https://piped.video';
                            }
                            return draft;
                          });
                        }}
                        className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                      >
                        <option value="invidious">Invidious</option>
                        <option value="piped">Piped</option>
                        <option value="nocookie">
                          {t('fbProviderNocookie', 'youtube-nocookie.com Embed')}
                        </option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-slate-300">
                        {t('fbInstanceLabel', 'Instance URL')}
                      </span>
                      <input
                        type="url"
                        disabled={settings.fallback.provider === 'nocookie'}
                        value={settings.fallback.instanceUrl}
                        onChange={(e) =>
                          void updateSettings((draft) => {
                            draft.fallback.instanceUrl = e.target.value;
                            return draft;
                          })
                        }
                        placeholder="https://yewtu.be"
                        className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 disabled:opacity-50 focus:border-sky-500 focus:outline-none"
                      />
                    </label>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 px-4 py-3 text-xs text-slate-400">
                  {t(
                    'mediaHotkeysHint',
                    'Player Hotkeys: [ (-0.25x), ] (+0.25x), \\ (Reset 1.0x), plus instant PNG frame capture & Picture-in-Picture icons inside the player bar.'
                  )}
                </div>
              </div>
            )}

            {activeTab === 'network' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ToggleSwitch
                    label={t('netCoreRulesetLabel', 'Core DeclarativeNetRequest Ruleset')}
                    description={t(
                      'netCoreRulesetDesc',
                      'Block DoubleClick, PageAd, PTracking, and ad telemetry endpoints'
                    )}
                    checked={settings.network.coreRulesetEnabled}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.network.coreRulesetEnabled = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label={t('netJsonPrunerLabel', 'Main-World JSON Payload Pruner')}
                    description={t(
                      'netJsonPrunerDesc',
                      'Strip adPlacements, playerAds & enforcement dialogs before player init'
                    )}
                    checked={settings.jsonPrunerEnabled}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.jsonPrunerEnabled = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label={t('netSsaiStripperLabel', 'SSAI Manifest Stream Stripper')}
                    description={t(
                      'netSsaiStripperDesc',
                      'Strip HLS CUE-OUT / DATERANGE & DASH ad Periods from media manifests'
                    )}
                    checked={settings.ssaiStripperEnabled}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.ssaiStripperEnabled = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label={t('netProceduralLabel', 'Procedural & Anti-Adblock Scanner')}
                    description={t(
                      'netProceduralDesc',
                      'Execute :has-text(), :xpath(), and enforcement dialog neutralization'
                    )}
                    checked={settings.proceduralCosmeticsEnabled}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.proceduralCosmeticsEnabled = val;
                        return draft;
                      })
                    }
                  />
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                      <Globe className="h-4 w-4 text-sky-400" />
                      {t('subTitle', 'Remote Filter-List Subscriptions')}
                    </div>
                    <button
                      type="button"
                      disabled={isRefreshingSubs}
                      onClick={() => void handleRefreshSubscriptions()}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/40 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isRefreshingSubs ? 'animate-spin' : ''}`}
                      />
                      {t('btnSyncAllLists', 'Sync All Lists')}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {t(
                      'subDesc',
                      'Subscribe to external EasyList/uAssets-compatible filter URLs (stored in IndexedDB, auto-refreshed every 12 hours).'
                    )}
                  </p>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[180px_1fr_auto]">
                    <input
                      type="text"
                      value={subNameInput}
                      onChange={(e) => setSubNameInput(e.target.value)}
                      placeholder={t('subPlaceholderName', 'List Name')}
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <input
                      type="url"
                      value={subUrlInput}
                      onChange={(e) => setSubUrlInput(e.target.value)}
                      placeholder="https://example.com/filters.txt"
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddSubscription()}
                      className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      {t('btnAddList', 'Add List')}
                    </button>
                  </div>

                  <div className="mt-3 space-y-2">
                    {settings.network.subscriptions.length === 0 ? (
                      <span className="text-xs text-slate-500">
                        {t('subEmpty', 'No remote filter lists added.')}
                      </span>
                    ) : (
                      settings.network.subscriptions.map((sub) => (
                        <div
                          key={sub.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                        >
                          <label className="flex min-w-0 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={sub.enabled}
                              onChange={() => void toggleSubscription(sub.id)}
                              className="accent-sky-500"
                            />
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-slate-200">{sub.name}</div>
                              <div className="truncate font-mono text-[10px] text-slate-500">
                                {sub.url}
                              </div>
                            </div>
                          </label>
                          <div className="flex items-center gap-3 text-[11px] text-slate-400">
                            <span>
                              {t('subRulesCount', '$1 rules', [String(sub.ruleCount)])}
                            </span>
                            <button
                              type="button"
                              onClick={() => void removeSubscription(sub.id)}
                              className="text-slate-400 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <h3 className="text-sm font-semibold text-slate-200">
                    {t('domTitle', 'Dynamic Custom Domain Blocklist')}
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {t(
                      'domDesc',
                      'Compiled live into Chrome DeclarativeNetRequest dynamic rules for YouTube tabs.'
                    )}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddDomain()}
                      placeholder={t('domPlaceholder', 'e.g. tracker.example.com')}
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddDomain}
                      className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      {t('btnAddRule', 'Add Rule')}
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {settings.network.customBlockedDomains.length === 0 ? (
                      <span className="text-xs text-slate-500">
                        {t('domEmpty', 'No custom domains added.')}
                      </span>
                    ) : (
                      settings.network.customBlockedDomains.map((domain) => (
                        <span
                          key={domain}
                          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-200"
                        >
                          {domain}
                          <button
                            type="button"
                            onClick={() =>
                              void updateSettings((draft) => {
                                draft.network.customBlockedDomains =
                                  draft.network.customBlockedDomains.filter((d) => d !== domain);
                                return draft;
                              })
                            }
                            className="text-slate-400 hover:text-rose-400"
                          >
                            ×
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                      <FileCode2 className="h-4 w-4 text-sky-400" />
                      {t('compTitle', 'ABP / uBO Filter-List Compiler')}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setRawRulesDraft((prev) =>
                          prev.trim() ? `${prev.trim()}\n${SAMPLE_FILTER_LIST}` : SAMPLE_FILTER_LIST
                        )
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-sky-500/40 hover:text-sky-300"
                    >
                      {t('btnInsertSampleRules', 'Insert Sample Rules')}
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {t(
                      'compDesc',
                      'Supports network filters (||domain^$xhr,script), exceptions (@@||...), cosmetics (##selector, #@#selector), procedural (:has-text(), :xpath()), and scriptlets (##+js(set-constant, ...)).'
                    )}
                  </p>

                  <textarea
                    rows={8}
                    value={rawRulesDraft}
                    onChange={(e) => setRawRulesDraft(e.target.value)}
                    spellCheck={false}
                    placeholder={t(
                      'compPlaceholder',
                      '! Paste Adblock Plus or uBlock Origin rules here...'
                    )}
                    className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    {compilerStats && (
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded-md bg-sky-500/15 px-2 py-1 font-mono text-sky-300">
                          {t('diagBlock', 'Block: $1', [String(compilerStats.networkBlockRules)])}
                        </span>
                        <span className="rounded-md bg-emerald-500/15 px-2 py-1 font-mono text-emerald-300">
                          {t('diagAllow', 'Allow: $1', [String(compilerStats.networkAllowRules)])}
                        </span>
                        <span className="rounded-md bg-violet-500/15 px-2 py-1 font-mono text-violet-300">
                          {t('diagCosmetic', 'Cosmetic: $1', [String(compilerStats.cosmeticRules)])}
                        </span>
                        <span className="rounded-md bg-amber-500/15 px-2 py-1 font-mono text-amber-300">
                          {t('diagProcedural', 'Procedural: $1', [
                            String(compilerStats.proceduralRules)
                          ])}
                        </span>
                        <span className="rounded-md bg-cyan-500/15 px-2 py-1 font-mono text-cyan-300">
                          {t('diagScriptlets', 'Scriptlets: $1', [
                            String(compilerStats.scriptletRules)
                          ])}
                        </span>
                        <span className="rounded-md bg-slate-800 px-2 py-1 font-mono text-slate-400">
                          {t('diagSkipped', 'Skipped: $1', [String(compilerStats.skippedLines)])}
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCompileAndSaveFilters()}
                      className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      {t('btnCompileApply', 'Compile & Apply Ruleset')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'sync' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <Lock className="h-4 w-4 text-sky-400" />
                    {t('syncTitle', 'Zero-Knowledge E2EE Profile Synchronization')}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {t(
                      'syncDesc',
                      'All settings, channel exceptions, custom filter rules, and telemetry are encrypted locally with PBKDF2 (250k iterations) + AES-256-GCM before leaving your device.'
                    )}
                  </p>
                </div>

                <ToggleSwitch
                  label={t('syncAutoLabel', 'Enable Automatic Background Sync')}
                  description={t(
                    'syncAutoDesc',
                    'Periodically push encrypted snapshots every 30 minutes'
                  )}
                  checked={settings.sync.enabled}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.sync.enabled = val;
                      return draft;
                    })
                  }
                />

                <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-300">
                      {t('syncServerLabel', 'Sync Server URL')}
                    </span>
                    <input
                      type="url"
                      value={syncServerDraft}
                      onChange={(e) => setSyncServerDraft(e.target.value)}
                      placeholder="http://localhost:8080"
                      className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-300">
                        {t('syncIdLabel', 'Sync Profile ID')}
                      </span>
                      <div className="mt-1.5 flex gap-2">
                        <input
                          type="text"
                          value={syncIdDraft}
                          onChange={(e) => setSyncIdDraft(e.target.value)}
                          placeholder="e.g. aegis-7f9c2a..."
                          className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setSyncIdDraft(generateRandomSyncId())}
                          className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium hover:bg-slate-700"
                        >
                          {t('btnGenerate', 'Generate')}
                        </button>
                      </div>
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-slate-300">
                        {t('syncPassLabel', 'Encryption Passphrase (min 8 chars)')}
                      </span>
                      <div className="relative mt-1.5">
                        <input
                          type={showSyncPassphrase ? 'text' : 'password'}
                          value={syncPassphraseDraft}
                          onChange={(e) => setSyncPassphraseDraft(e.target.value)}
                          placeholder={t(
                            'syncPassPlaceholder',
                            'Enter strong secret passphrase'
                          )}
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pr-10 pl-3.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSyncPassphrase(!showSyncPassphrase)}
                          className="absolute top-2.5 right-3 text-slate-400 hover:text-slate-200"
                        >
                          {showSyncPassphrase ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
                    <span className="text-xs text-slate-400">
                      {t('syncLastSyncedLabel', 'Last Synced:')}{' '}
                      {settings.sync.lastSyncedAt > 0
                        ? new Date(settings.sync.lastSyncedAt).toLocaleString()
                        : t('syncNever', 'Never')}
                    </span>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handleSaveSyncConfig()}
                        className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium hover:bg-slate-700 disabled:opacity-50"
                      >
                        {t('btnSaveConfig', 'Save Config')}
                      </button>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handlePullSync()}
                        className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
                      >
                        <CloudDownload className="h-4 w-4 text-emerald-400" />
                        {t('btnPullDecrypt', 'Pull & Decrypt')}
                      </button>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handlePushSync()}
                        className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                      >
                        <CloudUpload className="h-4 w-4" />
                        {t('btnPushSnapshot', 'Push Encrypted Snapshot')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'focus' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <ToggleSwitch
                  label={t('zenShortsLabel', 'Hide Shorts Everywhere')}
                  description={t('zenShortsDesc', 'Eliminate Shorts shelves and navigation links')}
                  checked={settings.distraction.hideShorts}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.distraction.hideShorts = val;
                      return draft;
                    })
                  }
                />
                <ToggleSwitch
                  label={t('zenCommentsLabel', 'Hide Comments Section')}
                  description={t(
                    'zenCommentsDesc',
                    'Focus purely on video content without comment threads'
                  )}
                  checked={settings.distraction.hideComments}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.distraction.hideComments = val;
                      return draft;
                    })
                  }
                />
                <ToggleSwitch
                  label={t('zenUpNextLabel', 'Hide Up-Next Sidebar')}
                  description={t(
                    'zenUpNextDesc',
                    'Remove algorithmic watch-next recommendations'
                  )}
                  checked={settings.distraction.hideRecommendations}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.distraction.hideRecommendations = val;
                      return draft;
                    })
                  }
                />
                <ToggleSwitch
                  label={t('zenHomeLabel', 'Zen Homepage')}
                  description={t('zenHomeDesc', 'Hide the algorithmic feed on youtube.com home')}
                  checked={settings.distraction.zenHomepage}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.distraction.zenHomepage = val;
                      return draft;
                    })
                  }
                />
              </div>
            )}

            {activeTab === 'audio' && (
              <div className="space-y-5">
                <ToggleSwitch
                  label={t('audioCompLabel', 'Enable Web Audio Dynamics Compressor')}
                  description={t(
                    'audioCompDesc',
                    'Smooths sudden volume spikes and boosts quiet dialogue'
                  )}
                  checked={settings.audio.normalizerEnabled}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.audio.normalizerEnabled = val;
                      return draft;
                    })
                  }
                />

                <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-3">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-300">
                      {t('audioThreshold', 'Threshold ($1 dB)', [
                        String(settings.audio.compressorThreshold)
                      ])}
                    </span>
                    <input
                      type="range"
                      min={-50}
                      max={-5}
                      step={1}
                      value={settings.audio.compressorThreshold}
                      onChange={(e) =>
                        void updateSettings((draft) => {
                          draft.audio.compressorThreshold = Number(e.target.value);
                          return draft;
                        })
                      }
                      className="mt-2 w-full accent-sky-500"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-300">
                      {t('audioRatio', 'Ratio ($1:1)', [String(settings.audio.compressorRatio)])}
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={1}
                      value={settings.audio.compressorRatio}
                      onChange={(e) =>
                        void updateSettings((draft) => {
                          draft.audio.compressorRatio = Number(e.target.value);
                          return draft;
                        })
                      }
                      className="mt-2 w-full accent-sky-500"
                    />
                  </label>

                  <label className="block">
                    <span className="text-xs font-medium text-slate-300">
                      {t('audioGain', 'Output Gain ($1x)', [
                        settings.audio.gainBoost.toFixed(1)
                      ])}
                    </span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      value={settings.audio.gainBoost}
                      onChange={(e) =>
                        void updateSettings((draft) => {
                          draft.audio.gainBoost = Number(e.target.value);
                          return draft;
                        })
                      }
                      className="mt-2 w-full accent-sky-500"
                    />
                  </label>
                </div>

                <ToggleSwitch
                  label={t('audioEqLabel', 'Enable 5-Band Parametric Equalizer')}
                  description={t(
                    'audioEqDesc',
                    'Shape bass, midrange clarity, and treble response in real time'
                  )}
                  checked={settings.audio.eqEnabled}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.audio.eqEnabled = val;
                      return draft;
                    })
                  }
                />

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                      <Sliders className="h-4 w-4 text-sky-400" />
                      {t('audioEqPresets', 'Equalizer Presets')}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(EQ_PRESETS).map(([presetName, bands]) => (
                        <button
                          key={presetName}
                          type="button"
                          onClick={() =>
                            void updateSettings((draft) => {
                              draft.audio.eqEnabled = true;
                              draft.audio.eqBands = [...bands] as [
                                number,
                                number,
                                number,
                                number,
                                number
                              ];
                              return draft;
                            })
                          }
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 hover:border-sky-500/40 hover:text-sky-300"
                        >
                          {presetName}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
                    {EQ_FREQUENCIES.map((freq, index) => {
                      const val = settings.audio.eqBands[index] ?? 0;
                      const label = freq >= 1000 ? `${freq / 1000} kHz` : `${freq} Hz`;
                      return (
                        <label
                          key={freq}
                          className="flex flex-col gap-1.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-3"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-300">{label}</span>
                            <span className="font-mono text-sky-400">
                              {val > 0 ? `+${val}` : val} dB
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={val}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value);
                              void updateSettings((draft) => {
                                draft.audio.eqBands[index] = nextVal;
                                return draft;
                              });
                            }}
                            className="w-full accent-sky-500"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}