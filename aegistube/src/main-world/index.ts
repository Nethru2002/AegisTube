import { BRIDGE_CHANNELS } from '@/shared/constants';
import { MainWorldConfigPayload } from '@/shared/types';
import { MediaController } from './media-controller';
import { NetworkInterceptor } from './network-interceptor';

document.documentElement.dataset.aegisMainWorld = '1';

const interceptor = new NetworkInterceptor();
const mediaController = new MediaController();

interceptor.install();
mediaController.install();

window.addEventListener(BRIDGE_CHANNELS.CONFIG_SYNC, (event: Event) => {
  const customEvent = event as CustomEvent<MainWorldConfigPayload>;
  if (customEvent.detail) {
    interceptor.updateConfig(customEvent.detail);
    mediaController.updateConfig(customEvent.detail);
  }
});