import { getSettings, subscribeStorage } from '@/shared/storage';
import { extractVideoId } from '@/shared/youtube';
import { AdGuardEngine } from './ad-guard-engine';
import { AudioEnhancer } from './audio-enhancer';
import { initializeMainWorldBridge } from './main-world-bridge';
import { ShadowHud } from './shadow-hud';
import { SponsorSkipEngine } from './sponsor-skip-engine';

async function bootstrap(): Promise<void> {
  initializeMainWorldBridge();

  const initialSettings = await getSettings();
  const hud = new ShadowHud();
  const adGuard = new AdGuardEngine(initialSettings, hud);
  const sponsorSkip = new SponsorSkipEngine(initialSettings, hud);
  const audioEnhancer = new AudioEnhancer(initialSettings.audio, initialSettings.enabled);

  let activeUrl = '';

  const handleNavigation = async (): Promise<void> => {
    const nextUrl = window.location.href;
    if (nextUrl === activeUrl) return;
    activeUrl = nextUrl;

    const videoId = extractVideoId(nextUrl);
    void chrome.runtime.sendMessage({
      type: 'UPDATE_TAB_STATE',
      videoId,
      segmentCount: 0
    });

    adGuard.tick();
    sponsorSkip.attachToVideoElement();
    await sponsorSkip.loadVideo(videoId);

    const video = document.querySelector<HTMLVideoElement>('video.html5-main-video');
    if (video) {
      audioEnhancer.applyToVideo(video);
    }
  };

  adGuard.start();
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
  });

  urlWatcher.observe(document.body, { childList: true, subtree: true });

  subscribeStorage((updatedSettings) => {
    adGuard.updateSettings(updatedSettings);
    sponsorSkip.updateSettings(updatedSettings);
    audioEnhancer.updateSettings(updatedSettings.audio, updatedSettings.enabled);
  });
}

void bootstrap();