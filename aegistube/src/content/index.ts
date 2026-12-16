import { getSettings, subscribeStorage } from '@/shared/storage';
import {
  ChannelProfile,
  ContentFilterBundle,
  ExtensionSettings,
  RuntimeResponse
} from '@/shared/types';
import { extractVideoId } from '@/shared/youtube';
import { AdGuardEngine } from './ad-guard-engine';
import { AudioEnhancer } from './audio-enhancer';
import { ChannelDetector, DetectedChannel } from './channel-detector';
import { MainWorldBridge } from './main-world-bridge';
import { PlayerTools } from './player-tools';
import { ShadowHud } from './shadow-hud';
import { SponsorSkipEngine } from './sponsor-skip-engine';

function buildFallbackUrl(settings: ExtensionSettings, videoId: string): string {
  const base = settings.fallback.instanceUrl.trim().replace(/\/+$/, '');
  if (settings.fallback.provider === 'nocookie') {
    return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`;
  }
  return `${base}/watch?v=${videoId}`;
}

async function bootstrap(): Promise<void> {
  const bridge = new MainWorldBridge();
  bridge.ensureMainWorldLoaded();

  let latestSettings: ExtensionSettings = await getSettings();
  const hud = new ShadowHud();
  const adGuard = new AdGuardEngine(latestSettings, hud);
  const sponsorSkip = new SponsorSkipEngine(latestSettings, hud);
  const audioEnhancer = new AudioEnhancer(latestSettings.audio, latestSettings.enabled);
  const playerTools = new PlayerTools(latestSettings, hud);

  const resolveChannelProfile = (channel: DetectedChannel | null): ChannelProfile | null => {
    if (!channel) return null;
    return latestSettings.whitelistedChannels[channel.channelId] ?? null;
  };

  const applyChannelOverrides = (channel: DetectedChannel | null): void => {
    const profile = resolveChannelProfile(channel);
    const isWhitelisted = Boolean(profile?.whitelisted);
    const disableSponsors = Boolean(profile?.whitelisted && profile?.disableSponsorBlock);

    adGuard.setChannelWhitelisted(isWhitelisted);
    sponsorSkip.setChannelDisabled(disableSponsors);
    playerTools.setChannelSpeedOverride(profile?.playbackRateOverride);
    bridge.syncConfig(latestSettings, isWhitelisted);
  };

  const refreshFilterBundle = async (): Promise<void> => {
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'GET_CONTENT_FILTER_BUNDLE'
      })) as RuntimeResponse<ContentFilterBundle>;
      if (res?.ok && res.data) {
        adGuard.setContentFilterBundle(res.data);
        const profile = resolveChannelProfile(channelDetector.getCurrent());
        bridge.setScriptlets(
          res.data.scriptlets,
          latestSettings,
          Boolean(profile?.whitelisted)
        );
      }
    } catch {
    }
  };

  const channelDetector = new ChannelDetector((channel) => {
    void chrome.runtime.sendMessage({
      type: 'UPDATE_CHANNEL_CONTEXT',
      channelId: channel?.channelId ?? null,
      channelName: channel?.channelName ?? null
    });
    applyChannelOverrides(channel);
  });

  bridge.start(
    latestSettings,
    false,
    (meta) => {
      channelDetector.ingestMainWorldMetadata(meta.channelId, meta.channelName);
    },
    () => {
      if (!latestSettings.enabled || !latestSettings.fallback.enabled) return;
      const vid = extractVideoId(window.location.href);
      if (!vid) return;
      const targetUrl = buildFallbackUrl(latestSettings, vid);
      if (latestSettings.fallback.autoRedirectOnBlock) {
        window.location.assign(targetUrl);
      } else {
        hud.showToast(`Playback blocked — open in ${latestSettings.fallback.provider}`, '#f59e0b', {
          onUndo: () => window.location.assign(targetUrl)
        });
      }
    }
  );

  let activeUrl = '';

  const handleNavigation = async (): Promise<void> => {
    const nextUrl = window.location.href;
    if (nextUrl === activeUrl) return;
    activeUrl = nextUrl;

    const videoId = extractVideoId(nextUrl);
    if (!videoId) {
      channelDetector.reset();
    }

    void chrome.runtime.sendMessage({
      type: 'UPDATE_TAB_STATE',
      videoId,
      segmentCount: 0
    });

    adGuard.tick();
    sponsorSkip.attachToVideoElement();
    playerTools.onVideoNavigated(videoId);
    channelDetector.scanDom();
    applyChannelOverrides(channelDetector.getCurrent());
    await sponsorSkip.loadVideo(videoId);

    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (video) {
      audioEnhancer.applyToVideo(video);
    }
  };

  adGuard.start();
  await refreshFilterBundle();
  await handleNavigation();

  window.addEventListener('yt-navigate-finish', () => {
    void handleNavigation();
  });

  window.addEventListener('popstate', () => {
    void handleNavigation();
  });

  const urlWatcher = new MutationObserver(() => {
    if (window.location.href !== activeUrl) {
      void handleNavigation();
    }
    sponsorSkip.attachToVideoElement();
    playerTools.attach();
    channelDetector.scanDom();
  });

  urlWatcher.observe(document.documentElement, { childList: true, subtree: true });

  subscribeStorage((updatedSettings) => {
    latestSettings = updatedSettings;
    adGuard.updateSettings(updatedSettings);
    sponsorSkip.updateSettings(updatedSettings);
    audioEnhancer.updateSettings(updatedSettings.audio, updatedSettings.enabled);
    playerTools.updateSettings(updatedSettings);
    applyChannelOverrides(channelDetector.getCurrent());
    void refreshFilterBundle();
  });
}

void bootstrap();