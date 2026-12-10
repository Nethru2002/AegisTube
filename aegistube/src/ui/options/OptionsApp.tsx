import { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  FastForward,
  LayoutGrid,
  Network,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  Volume2
} from 'lucide-react';
import { CATEGORY_META } from '@/shared/constants';
import { ExtensionSettings, SponsorCategory } from '@/shared/types';
import { formatDuration } from '@/shared/youtube';
import { StatCard } from '@/ui/components/StatCard';
import { ToggleSwitch } from '@/ui/components/ToggleSwitch';
import { useAppStore } from '@/ui/store/useAppStore';

type TabKey = 'overview' | 'sponsorblock' | 'network' | 'focus' | 'audio';

export function OptionsApp() {
  const {
    settings,
    stats,
    initialized,
    init,
    updateSettings,
    toggleCategory,
    resetStats,
    clearCache
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [domainInput, setDomainInput] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void init().then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup?.();
  }, [init]);

  const notify = (msg: string) => {
    setStatusBanner(msg);
    window.setTimeout(() => setStatusBanner(null), 3000);
  };

  const handleAddDomain = () => {
    const clean = domainInput.trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(clean)) {
      notify('Enter a valid domain such as ads.example.com');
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
        notify('Invalid JSON configuration file');
      }
    };
    reader.readAsText(file);
  };

  if (!initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-400">
        Loading Enterprise Console...
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: typeof Activity }> = [
    { key: 'overview', label: 'Telemetry', icon: Activity },
    { key: 'sponsorblock', label: 'SponsorBlock', icon: FastForward },
    { key: 'network', label: 'Network Rules', icon: Network },
    { key: 'focus', label: 'Zen Layout', icon: LayoutGrid },
    { key: 'audio', label: 'Audio DSP', icon: Volume2 }
  ];

  const maxDaily = Math.max(
    1,
    ...stats.dailyHistory.map((d) => d.adsBlocked + d.sponsorsSkipped)
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">AegisTube Control Studio</h1>
              <p className="text-sm text-slate-400">
                Manifest V3 Filtering, k-Anonymity Sponsor Skipping & Audio Normalization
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
              Export Config
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-700">
              <Upload className="h-4 w-4" />
              Import Config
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
          <div className="mb-6 rounded-xl border border-sky-500/30 bg-sky-950/40 px-4 py-2.5 text-sm text-sky-300">
            {statusBanner}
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
                  className={`flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-left text-sm font-medium transition ${
                    active
                      ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200 border border-transparent'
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
                    title="Total Ads Neutralized"
                    value={stats.totalAdsBlocked}
                    icon={<Shield className="h-4 w-4" />}
                  />
                  <StatCard
                    title="Total Sponsors Skipped"
                    value={stats.totalSponsorsSkipped}
                    icon={<FastForward className="h-4 w-4" />}
                    accentClass="text-emerald-400"
                  />
                  <StatCard
                    title="Cumulative Time Saved"
                    value={formatDuration(stats.totalSecondsSaved)}
                    icon={<Activity className="h-4 w-4" />}
                    accentClass="text-violet-400"
                  />
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <h2 className="mb-4 text-sm font-semibold text-slate-200">
                    30-Day Activity Distribution
                  </h2>
                  {stats.dailyHistory.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">
                      No activity recorded yet. Watch videos on YouTube to populate analytics.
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
                    Flush Segment Cache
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
                    Reset Telemetry
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'sponsorblock' && (
              <div className="space-y-4">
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
                    description="Show Shadow DOM notification with Undo trigger"
                    checked={settings.showToastNotifications}
                    onChange={(val) =>
                      void updateSettings((draft) => {
                        draft.showToastNotifications = val;
                        return draft;
                      })
                    }
                  />
                </div>

                <h3 className="pt-2 text-sm font-semibold text-slate-200">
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

            {activeTab === 'network' && (
              <div className="space-y-5">
                <ToggleSwitch
                  label="Core DeclarativeNetRequest Ruleset"
                  description="Block DoubleClick, PageAd, PTracking, and ad telemetry endpoints at network layer"
                  checked={settings.network.coreRulesetEnabled}
                  onChange={(val) =>
                    void updateSettings((draft) => {
                      draft.network.coreRulesetEnabled = val;
                      return draft;
                    })
                  }
                />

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
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}