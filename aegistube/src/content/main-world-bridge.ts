interface AegisPageEventDetail {
  type: string;
  payload?: unknown;
}

const BRIDGE_EVENT_NAME = 'AegisTubeMainBridgeEvent';

export function initializeMainWorldBridge(): void {
  if (document.getElementById('aegistube-main-bridge')) return;

  const script = document.createElement('script');
  script.id = 'aegistube-main-bridge';
  script.textContent = `
    (() => {
      const dispatchToExtension = (type, payload) => {
        window.dispatchEvent(
          new CustomEvent('${BRIDGE_EVENT_NAME}', {
            detail: { type, payload }
          })
        );
      };

      const originalFetch = window.fetch;
      window.fetch = async (...args) => {
        const urlString = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        if (urlString.includes('/youtubei/v1/player') && urlString.includes('adformat')) {
          dispatchToExtension('INTERCEPTED_AD_PAYLOAD', { url: urlString });
        }
        return originalFetch.apply(window, args);
      };

      const origDefineProperty = Object.defineProperty;
      Object.defineProperty = function(obj, prop, desc) {
        if (prop === 'ad_block_detected' || prop === 'isAdBlockActive') {
          if (desc && 'value' in desc) {
            desc.value = false;
          }
        }
        return origDefineProperty.call(Object, obj, prop, desc);
      };
    })();
  `;

  (document.head || document.documentElement).appendChild(script);
  script.remove();

  window.addEventListener(BRIDGE_EVENT_NAME, (event: Event) => {
    const customEvent = event as CustomEvent<AegisPageEventDetail>;
    if (customEvent.detail?.type === 'INTERCEPTED_AD_PAYLOAD') {
      void chrome.runtime.sendMessage({
        type: 'RECORD_AD_BLOCKED',
        count: 1,
        estimatedSeconds: 15
      });
    }
  });
}