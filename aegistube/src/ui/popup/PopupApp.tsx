import { useEffect } from 'react';
import {
  Clock,
  FastForward,
  Power,
  Settings,
  ShieldCheck,
  Sliders,
  Volume2
} from 'lucide-react';
import { formatDuration } from '@/shared/youtube';
import { StatCard } from '@/ui/components/StatCard';
import { ToggleSwitch } from '@/ui/components/ToggleSwitch';
import { useAppStore } from '@/ui/store/useAppStore';

export function PopupApp() {
  const { settings, stats, tabSession, initialized, init, updateSettings } = useAppStore();

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void init().then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup?.();
  }, [init]);

  if (!initialized) {
    return (
      <div className="flex h-130 w-95 items-center justify-center bg-slate-950 text-sm text-slate-400">
        Initializing AegisTube Engine...
      </div>
    );
  }

  return (
    <div className="flex w-95 flex-col gap-3.5 bg-slate-950 p-4 text-slate-100">
      <header className="flex items-center justify-between rounded-2xl border border-slate-800 bg-linear-to-br from-slate-900 to-slate-950 p-3.5">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
              settings.enabled ? 'bg-sky-500/20 text-sky-400' : 'bg-slate-800 text-slate-500'
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-wide text-slate-50">AEGISTUBE</h1>
            <p className="text-[11px] text-slate-400">
              {settings.enabled ? 'Protection Active' : 'Protection Paused'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => chrome.runtime.openOptionsPage()}
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-700 hover:text-white"
            title="Open Enterprise Dashboard"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              void updateSettings((draft) => {
                draft.enabled = !draft.enabled;
                return draft;
              })
            }
            className={`rounded-lg border p-2 transition ${
              settings.enabled
                ? 'border-sky-500/40 bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-white'
            }`}
            title="Master Switch"
          >
            <Power className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <StatCard
          title="Ads Blocked"
          value={stats.totalAdsBlocked}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatCard
          title="Skipped"
          value={stats.totalSponsorsSkipped}
          icon={<FastForward className="h-4 w-4" />}
          accentClass="text-emerald-400"
        />
        <StatCard
          title="Saved"
          value={formatDuration(stats.totalSecondsSaved)}
          icon={<Clock className="h-4 w-4" />}
          accentClass="text-violet-400"
        />
      </div>

      {tabSession?.videoId && (
        <div className="flex items-center justify-between rounded-xl border border-sky-500/25 bg-sky-950/20 px-3 py-2 text-xs">
          <div className="truncate font-mono text-sky-300">Video: {tabSession.videoId}</div>
          <div className="shrink-0 text-slate-300">
            {tabSession.activeSegments.length} segments indexed
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <ToggleSwitch
          label="Ad Guard & Auto-Skip"
          description="Neutralize DOM banners & video ad streams"
          checked={settings.adGuardEnabled}
          disabled={!settings.enabled}
          onChange={(val) =>
            void updateSettings((draft) => {
              draft.adGuardEnabled = val;
              return draft;
            })
          }
        />

        <ToggleSwitch
          label="SponsorBlock Engine"
          description="Skip in-video sponsors via SHA-256 lookup"
          checked={settings.sponsorBlockEnabled}
          disabled={!settings.enabled}
          onChange={(val) =>
            void updateSettings((draft) => {
              draft.sponsorBlockEnabled = val;
              return draft;
            })
          }
        />

        <ToggleSwitch
          label="Audio Loudness Normalizer"
          description="Web Audio dynamics compressor & gain stage"
          checked={settings.audio.normalizerEnabled}
          disabled={!settings.enabled}
          onChange={(val) =>
            void updateSettings((draft) => {
              draft.audio.normalizerEnabled = val;
              return draft;
            })
          }
        />

        <ToggleSwitch
          label="Hide YouTube Shorts"
          description="Remove Shorts shelves & sidebar triggers"
          checked={settings.distraction.hideShorts}
          disabled={!settings.enabled}
          onChange={(val) =>
            void updateSettings((draft) => {
              draft.distraction.hideShorts = val;
              return draft;
            })
          }
        />
      </div>

      <footer className="flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-xs text-slate-400">
        <span className="flex items-center gap-1.5">
          <Volume2 className="h-3.5 w-3.5 text-sky-400" />
          Rate: {settings.adAccelerationRate}x
        </span>
        <button
          type="button"
          onClick={() => chrome.runtime.openOptionsPage()}
          className="flex items-center gap-1 text-sky-400 hover:text-sky-300"
        >
          <Sliders className="h-3.5 w-3.5" />
          Full Studio
        </button>
      </footer>
    </div>
  );
}