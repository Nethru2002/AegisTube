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
      notify('Enter a valid domain such as ads.example.com', true);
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
    notify(`Added ${clean} to dynamic ruleset`);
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
        `Compiled ${compiled.networkBlockRules} block, ${compiled.networkAllowRules} allow, ${compiled.cosmeticRules} cosmetic, ${compiled.proceduralRules} procedural, and ${compiled.scriptletRules} scriptlet rules`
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
        notify('Subscription URL must use http or https', true);
        return;
      }
    } catch {
      notify('Enter a valid subscription URL', true);
      return;
    }

    await addSubscription(subNameInput.trim(), cleanUrl);
    setSubNameInput('');
    setSubUrlInput('');
    notify('Added filter subscription. Click Sync All Lists to fetch rules.');
  };

  const handleRefreshSubscriptions = async () => {
    setIsRefreshingSubs(true);
    try {
      const updated = await refreshSubscriptions();
      notify(`Updated ${updated.filter((s) => s.enabled).length} active subscription(s)`);
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to refresh subscriptions', true);
    } finally {
      setIsRefreshingSubs(false);
    }
  };

  const handleAddChannel = () => {
    const rawId = channelIdInput.trim();
    if (!rawId || (!rawId.startsWith('UC') && !rawId.startsWith('@'))) {
      notify('Enter a valid Channel ID (UC...) or handle (@username)', true);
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
    notify(`Added channel rule for ${profile.channelName}`);
  };

  const handleSaveUserId = () => {
    const trimmed = userIdDraft.trim();
    if (trimmed.length < 30) {
      notify('SponsorBlock UserID must be at least 30 characters long', true);
      return;
    }
    void updateSettings((draft) => {
      draft.sponsorBlockUserId = trimmed;
      return draft;
    });
    notify('SponsorBlock contributor UserID updated');
  };

  const handleCopyUserId = async () => {
    if (!settings.sponsorBlockUserId) return;
    await navigator.clipboard.writeText(settings.sponsorBlockUserId);
    notify('Private UserID copied to clipboard');
  };

  const handleSaveSyncConfig = async () => {
    await updateSettings((draft) => {
      draft.sync.serverUrl = syncServerDraft.trim() || 'http://localhost:8080';
      draft.sync.syncId = syncIdDraft.trim();
      draft.sync.passphrase = syncPassphraseDraft;
      return draft;
    });
    notify('Sync credentials saved locally');
  };

  const handlePushSync = async () => {
    setIsSyncing(true);
    try {
      await handleSaveSyncConfig();
      await pushE2eeSync();
      notify('Encrypted profile pushed to sync server');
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
      notify('Encrypted profile pulled and decrypted successfully');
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
        const parsed = JSON.parse(String(reader.result)) as ExtensionSettings;
        void updateSettings(() => parsed);
        notify('Configuration imported successfully');
      } catch {
        notify('Invalid JSON configuration file', true);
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
                        const pct = Math.max(8, Math.round((total / maxDaily) * 100));
                        return (
                          <div
                            key={day.date}
                            className="group relative flex flex-1 flex-col items-center justify-end"
                            title={`${day.date}: ${day.adsBlocked} ads, ${day.sponsorsSkipped} skips`}
                          >
                            <div
                              style={{ height: `${pct}%` }}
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
                      notify('SponsorBlock cache purged');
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
                      notify('Telemetry counters reset');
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
                    label="Timeline Segment Markers"
                    description="Render color-coded markers on YouTube seek bar"
                    checked={settings.showTimelineMarkers}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.showTimelineMarkers = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Skip Toast Notifications"
                    description="Show Shadow DOM notification with Undo & Vote triggers"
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
                    SponsorBlock Contributor Identity (Private UserID)
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Used when submitting or voting on segments. Keep this secret to preserve your
                    contributor reputation across devices.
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
                        title={showUserId ? 'Hide UserID' : 'Reveal UserID'}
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
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveUserId}
                      className="rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      Save ID
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void regenerateSponsorUserId();
                        notify('Generated new cryptographic SponsorBlock UserID');
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium hover:bg-slate-700"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Regenerate
                    </button>
                  </div>
                </div>

                <h3 className="pt-1 text-sm font-semibold text-slate-200">
                  Active Segment Categories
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
                    Add Channel Exception / Override
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Support specific creators by allowing ads or setting custom playback defaults.
                    You can also whitelist directly from the popup while watching any video.
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
                    <input
                      type="text"
                      value={channelIdInput}
                      onChange={(e) => setChannelIdInput(e.target.value)}
                      placeholder="Channel ID (UC...) or @handle"
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={channelNameInput}
                      onChange={(e) => setChannelNameInput(e.target.value)}
                      placeholder="Display Name (optional)"
                      className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddChannel}
                      className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      Add Channel
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-200">
                    Configured Channels ({channelProfiles.length})
                  </h3>

                  {channelProfiles.length === 0 ? (
                    <div className="rounded-xl border border-slate-800/80 bg-slate-950/40 py-8 text-center text-sm text-slate-500">
                      No channels whitelisted yet.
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
                            Allow Ads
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
                            Disable SponsorBlock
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
                            <option value="">Speed: Default</option>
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
                            title="Remove channel rule"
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
                      Preferred Video Quality
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Automatically locks resolution when a video loads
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
                      <option value="auto">YouTube Auto</option>
                      <option value="highres">Highest Available (8K / 4K)</option>
                      <option value="hd2160">4K (2160p)</option>
                      <option value="hd1440">1440p QHD</option>
                      <option value="hd1080">1080p HD</option>
                      <option value="hd720">720p HD</option>
                      <option value="large">480p</option>
                      <option value="medium">360p</option>
                      <option value="small">240p</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-xs font-semibold text-slate-200">
                      Video Codec Preference
                    </span>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Filter MediaSource codec negotiation at stream startup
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
                      <option value="auto">Auto (Browser Default)</option>
                      <option value="vp9">VP9 (Balanced 4K / Hardware Decode)</option>
                      <option value="av1">AV1 (Modern High Efficiency)</option>
                      <option value="h264">H.264 (Maximum Compatibility / Low CPU)</option>
                    </select>
                  </label>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200">
                      Default Playback Speed ({settings.media.defaultPlaybackRate.toFixed(2)}x)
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
                      Reset 1.0x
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
                    label="Lock Playback Rate"
                    description="Re-apply default speed whenever YouTube resets rate"
                    checked={settings.media.lockPlaybackRate}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.media.lockPlaybackRate = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Shift + Wheel Speed Scrubbing"
                    description="Hold Shift and scroll over the player to adjust speed by 0.1x"
                    checked={settings.media.mouseWheelSpeedControl}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.media.mouseWheelSpeedControl = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Prevent Background Tab Pause"
                    description="Spoof visibilityState so playlists keep playing in background tabs"
                    checked={settings.media.preventBackgroundPause}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.media.preventBackgroundPause = val;
                        return draft;
                      })
                    }
                  />
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <ExternalLink className="h-4 w-4 text-sky-400" />
                    Alternative Frontend Fallback (Invidious / Piped / Embed)
                  </div>
                  <p className="text-xs text-slate-400">
                    When YouTube blocks playback due to age-gates, region locks, or enforcement
                    screens, open the video in an alternative frontend.
                  </p>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <ToggleSwitch
                      label="Enable Fallback Recovery"
                      description="Offer fallback routing when playback is blocked"
                      checked={settings.fallback.enabled}
                      onChange={(val) =>
                        void updateSettings((draft) => {
                          draft.fallback.enabled = val;
                          return draft;
                        })
                      }
                    />
                    <ToggleSwitch
                      label="Auto-Redirect Immediately"
                      description="Redirect automatically instead of showing confirmation toast"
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
                      <span className="text-xs font-semibold text-slate-300">Provider</span>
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
                        <option value="nocookie">youtube-nocookie.com Embed</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-slate-300">
                        Instance URL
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
                  Player Hotkeys: <span className="font-mono text-slate-200">[</span> (-0.25x),{' '}
                  <span className="font-mono text-slate-200">]</span> (+0.25x),{' '}
                  <span className="font-mono text-slate-200">\</span> (Reset 1.0x), plus instant
                  PNG frame capture & Picture-in-Picture icons inside the player bar.
                </div>
              </div>
            )}

            {activeTab === 'network' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ToggleSwitch
                    label="Core DeclarativeNetRequest Ruleset"
                    description="Block DoubleClick, PageAd, PTracking, and ad telemetry endpoints"
                    checked={settings.network.coreRulesetEnabled}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.network.coreRulesetEnabled = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Main-World JSON Payload Pruner"
                    description="Strip adPlacements, playerAds & enforcement dialogs before player init"
                    checked={settings.jsonPrunerEnabled}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.jsonPrunerEnabled = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label="SSAI Manifest Stream Stripper"
                    description="Strip HLS CUE-OUT / DATERANGE & DASH ad Periods from media manifests"
                    checked={settings.ssaiStripperEnabled}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.ssaiStripperEnabled = val;
                        return draft;
                      })
                    }
                  />
                  <ToggleSwitch
                    label="Procedural & Anti-Adblock Scanner"
                    description="Execute :has-text(), :xpath(), and enforcement dialog neutralization"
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
                      Remote Filter-List Subscriptions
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
                      Sync All Lists
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Subscribe to external EasyList/uAssets-compatible filter URLs (stored in
                    IndexedDB, auto-refreshed every 12 hours).
                  </p>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[180px_1fr_auto]">
                    <input
                      type="text"
                      value={subNameInput}
                      onChange={(e) => setSubNameInput(e.target.value)}
                      placeholder="List Name"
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
                      Add List
                    </button>
                  </div>

                  <div className="mt-3 space-y-2">
                    {settings.network.subscriptions.length === 0 ? (
                      <span className="text-xs text-slate-500">No remote filter lists added.</span>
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
                            <span>{sub.ruleCount} rules</span>
                            <button
                              type="button"
                              onClick={() => void removeSubscription(sub.id)}
                              className="text-slate-400 hover:text-rose-400"
                              title="Remove subscription"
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
                    Dynamic Custom Domain Blocklist
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Compiled live into Chrome DeclarativeNetRequest dynamic rules for YouTube tabs.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddDomain()}
                      placeholder="e.g. tracker.example.com"
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddDomain}
                      className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400"
                    >
                      Add Rule
                    </button>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {settings.network.customBlockedDomains.length === 0 ? (
                      <span className="text-xs text-slate-500">No custom domains added.</span>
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
                      ABP / uBO Filter-List Compiler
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
                    Supports network filters (`||domain^$xhr,script`), exceptions (`@@||...`),
                    cosmetics (`##selector`, `#@#selector`), procedural (`:has-text()`, `:xpath()`),
                    and scriptlets (`##+js(set-constant, ...)`).
                  </p>

                  <textarea
                    rows={8}
                    value={rawRulesDraft}
                    onChange={(e) => setRawRulesDraft(e.target.value)}
                    spellCheck={false}
                    placeholder="! Paste Adblock Plus or uBlock Origin rules here..."
                    className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    {compilerStats && (
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded-md bg-sky-500/15 px-2 py-1 font-mono text-sky-300">
                          Block: {compilerStats.networkBlockRules}
                        </span>
                        <span className="rounded-md bg-emerald-500/15 px-2 py-1 font-mono text-emerald-300">
                          Allow: {compilerStats.networkAllowRules}
                        </span>
                        <span className="rounded-md bg-violet-500/15 px-2 py-1 font-mono text-violet-300">
                          Cosmetic: {compilerStats.cosmeticRules}
                        </span>
                        <span className="rounded-md bg-amber-500/15 px-2 py-1 font-mono text-amber-300">
                          Procedural: {compilerStats.proceduralRules}
                        </span>
                        <span className="rounded-md bg-cyan-500/15 px-2 py-1 font-mono text-cyan-300">
                          Scriptlets: {compilerStats.scriptletRules}
                        </span>
                        <span className="rounded-md bg-slate-800 px-2 py-1 font-mono text-slate-400">
                          Skipped: {compilerStats.skippedLines}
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
                    Zero-Knowledge E2EE Profile Synchronization
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    All settings, channel exceptions, custom filter rules, and telemetry are encrypted
                    locally with PBKDF2 (250k iterations) + AES-256-GCM before leaving your device.
                  </p>
                </div>

                <ToggleSwitch
                  label="Enable Automatic Background Sync"
                  description="Periodically push encrypted snapshots every 30 minutes"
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
                    <span className="text-xs font-semibold text-slate-300">Sync Server URL</span>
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
                      <span className="text-xs font-semibold text-slate-300">Sync Profile ID</span>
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
                          Generate
                        </button>
                      </div>
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-slate-300">
                        Encryption Passphrase (min 8 chars)
                      </span>
                      <div className="relative mt-1.5">
                        <input
                          type={showSyncPassphrase ? 'text' : 'password'}
                          value={syncPassphraseDraft}
                          onChange={(e) => setSyncPassphraseDraft(e.target.value)}
                          placeholder="Enter strong secret passphrase"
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
                      Last Synced:{' '}
                      {settings.sync.lastSyncedAt > 0
                        ? new Date(settings.sync.lastSyncedAt).toLocaleString()
                        : 'Never'}
                    </span>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handleSaveSyncConfig()}
                        className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium hover:bg-slate-700 disabled:opacity-50"
                      >
                        Save Config
                      </button>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handlePullSync()}
                        className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-50"
                      >
                        <CloudDownload className="h-4 w-4 text-emerald-400" />
                        Pull & Decrypt
                      </button>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void handlePushSync()}
                        className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                      >
                        <CloudUpload className="h-4 w-4" />
                        Push Encrypted Snapshot
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'focus' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <ToggleSwitch
                  label="Hide Shorts Everywhere"
                  description="Eliminate Shorts shelves and navigation links"
                  checked={settings.distraction.hideShorts}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.distraction.hideShorts = val;
                      return draft;
                    })
                  }
                />
                <ToggleSwitch
                  label="Hide Comments Section"
                  description="Focus purely on video content without comment threads"
                  checked={settings.distraction.hideComments}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.distraction.hideComments = val;
                      return draft;
                    })
                  }
                />
                <ToggleSwitch
                  label="Hide Up-Next Sidebar"
                  description="Remove algorithmic watch-next recommendations"
                  checked={settings.distraction.hideRecommendations}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.distraction.hideRecommendations = val;
                      return draft;
                    })
                  }
                />
                <ToggleSwitch
                  label="Zen Homepage"
                  description="Hide the algorithmic feed on youtube.com home"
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
                  label="Enable Web Audio Dynamics Compressor"
                  description="Smooths sudden volume spikes and boosts quiet dialogue"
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
                      Threshold ({settings.audio.compressorThreshold} dB)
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
                      Ratio ({settings.audio.compressorRatio}:1)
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
                      Output Gain ({settings.audio.gainBoost.toFixed(1)}x)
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
                  label="Enable 5-Band Parametric Equalizer"
                  description="Shape bass, midrange clarity, and treble response in real time"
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
                      Equalizer Presets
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