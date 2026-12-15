import { useEffect } from 'react';
import {
  Clock,
  FastForward,
  Film,
  Heart,
  Power,
  Settings,
  ShieldCheck,
  ShieldOff,
  Sliders,
  Volume2
} from 'lucide-react';
import { t } from '@/shared/i18n';
import { CodecPreference, QualityPreference } from '@/shared/types';
import { formatDuration } from '@/shared/youtube';
import { StatCard } from '@/ui/components/StatCard';
import { ToggleSwitch } from '@/ui/components/ToggleSwitch';
import { useAppStore } from '@/ui/store/useAppStore';

export function PopupApp() {
  const {
    settings,
    stats,
    tabSession,
    initialized,
    init,
    updateSettings,
    toggleChannelWhitelist
  } = useAppStore();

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
        {t('popupInitializing', 'Initializing AegisTube Engine...')}
      </div>
    );
  }

  const channelId = tabSession?.channelId ?? null;
  const channelName = tabSession?.channelName || channelId || '';
  const channelProfile = channelId ? settings.whitelistedChannels[channelId] : undefined;
  const isChannelWhitelisted = Boolean(channelProfile?.whitelisted);

  return (
    <div className="flex w-95 flex-col gap-3 bg-slate-950 p-4 text-slate-100">
      <header className="flex items-center justify-between rounded-2xl border border-slate-800 bg-linear-to-br from-slate-900 to-slate-950 p-3.5">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl ${
              settings.enabled
                ? isChannelWhitelisted
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-sky-500/20 text-sky-400'
                : 'bg-slate-800 text-slate-500'
            }`}
          >
            {isChannelWhitelisted ? (
              <ShieldOff className="h-5 w-5" />
            ) : (
              <ShieldCheck className="h-5 w-5" />
            )}
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-wide text-slate-50">
              {t('popupBrand', 'AEGISTUBE')}
            </h1>
            <p className="text-[11px] text-slate-400">
              {!settings.enabled
                ? t('statusPaused', 'Protection Paused')
                : isChannelWhitelisted
                  ? t('statusWhitelisted', 'Channel Whitelisted')
                  : t('statusProtected', 'Protection Active')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => chrome.runtime.openOptionsPage()}
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-700 hover:text-white"
            title={t('btnOpenStudioTitle', 'Open Control Studio')}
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
            title={t('btnMasterSwitchTitle', 'Master Switch')}
          >
            <Power className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <StatCard
          title={t('statAdsBlocked', 'Ads Blocked')}
          value={stats.totalAdsBlocked}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatCard
          title={t('statSkipped', 'Skipped')}
          value={stats.totalSponsorsSkipped}
          icon={<FastForward className="h-4 w-4" />}
          accentClass="text-emerald-400"
        />
        <StatCard
          title={t('statSaved', 'Saved')}
          value={formatDuration(stats.totalSecondsSaved)}
          icon={<Clock className="h-4 w-4" />}
          accentClass="text-violet-400"
        />
      </div>

      {channelId && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-200">{channelName}</div>
            <div className="truncate font-mono text-[10px] text-slate-500">{channelId}</div>
          </div>
          <button
            type="button"
            onClick={() => void toggleChannelWhitelist(channelId, channelName)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              isChannelWhitelisted
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-sky-500/40 hover:text-sky-300'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isChannelWhitelisted ? 'fill-amber-400' : ''}`} />
            {isChannelWhitelisted
              ? t('btnWhitelisted', 'Whitelisted')
              : t('btnWhitelist', 'Whitelist')}
          </button>
        </div>
      )}

      {tabSession?.videoId && (
        <div className="flex items-center justify-between rounded-xl border border-sky-500/25 bg-sky-950/20 px-3 py-2 text-xs">
          <div className="truncate font-mono text-sky-300">
            {t('labelVideoPrefix', 'Video: $1', [tabSession.videoId])}
          </div>
          <div className="shrink-0 text-slate-300">
            {t('labelSegmentsIndexed', '$1 segments indexed', [
              String(tabSession.activeSegments.length)
            ])}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <ToggleSwitch
          label={t('toggleAdGuardLabel', 'Ad Guard & Auto-Skip')}
          description={t('toggleAdGuardDesc', 'Neutralize DOM banners & video ad streams')}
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
          label={t('toggleSponsorBlockLabel', 'SponsorBlock Engine')}
          description={t('toggleSponsorBlockDesc', 'Skip in-video sponsors via SHA-256 lookup')}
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
          label={t('toggleAudioLabel', 'Audio Loudness & 5-Band EQ')}
          description={t('toggleAudioDesc', 'Web Audio dynamics compressor & EQ filters')}
          checked={settings.audio.normalizerEnabled || settings.audio.eqEnabled}
          disabled={!settings.enabled}
          onChange={(val) =>
            void updateSettings((draft) => {
              draft.audio.normalizerEnabled = val;
              draft.audio.eqEnabled = val;
              return draft;
            })
          }
        />

        <ToggleSwitch
          label={t('toggleShortsLabel', 'Hide YouTube Shorts')}
          description={t('toggleShortsDesc', 'Remove Shorts shelves & sidebar triggers')}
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

      <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-800/80 bg-slate-900/60 p-2.5">
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
            <Film className="h-3 w-3 text-sky-400" />
            {t('labelQuality', 'Quality')}
          </span>
          <select
            disabled={!settings.enabled}
            value={settings.media.preferredQuality}
            onChange={(e) =>
              void updateSettings((draft) => {
                draft.media.preferredQuality = e.target.value as QualityPreference;
                return draft;
              })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            <option value="auto">{t('optionAuto', 'Auto')}</option>
            <option value="highres">{t('optionMax', 'Max')}</option>
            <option value="hd2160">4K</option>
            <option value="hd1440">1440p</option>
            <option value="hd1080">1080p</option>
            <option value="hd720">720p</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-medium text-slate-400">
            {t('labelCodec', 'Codec')}
          </span>
          <select
            disabled={!settings.enabled}
            value={settings.codecPreference}
            onChange={(e) =>
              void updateSettings((draft) => {
                draft.codecPreference = e.target.value as CodecPreference;
                return draft;
              })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            <option value="auto">{t('optionAuto', 'Auto')}</option>
            <option value="vp9">VP9</option>
            <option value="av1">AV1</option>
            <option value="h264">H.264</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-medium text-slate-400">
            {t('labelSpeed', 'Speed')}
          </span>
          <select
            disabled={!settings.enabled}
            value={settings.media.defaultPlaybackRate}
            onChange={(e) =>
              void updateSettings((draft) => {
                draft.media.defaultPlaybackRate = Number(e.target.value);
                return draft;
              })
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1 text-[11px] text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            <option value={1}>1.0x</option>
            <option value={1.25}>1.25x</option>
            <option value={1.5}>1.5x</option>
            <option value={1.75}>1.75x</option>
            <option value={2}>2.0x</option>
          </select>
        </label>
      </div>

      <footer className="flex items-center justify-between border-t border-slate-800/80 pt-2 text-xs text-slate-400">
        <span className="flex items-center gap-1.5">
          <Volume2 className="h-3.5 w-3.5 text-sky-400" />
          {settings.media.preventBackgroundPause
            ? t('footerBgPlayOn', 'BG Play: On')
            : t('footerBgPlayOff', 'BG Play: Off')}
        </span>
        <button
          type="button"
          onClick={() => chrome.runtime.openOptionsPage()}
          className="flex items-center gap-1 text-sky-400 hover:text-sky-300"
        >
          <Sliders className="h-3.5 w-3.5" />
          {t('footerFullStudio', 'Full Studio')}
        </button>
      </footer>
    </div>
  );
}