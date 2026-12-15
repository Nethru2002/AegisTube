export function t(key: string, fallback = ''): string {
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n?.getMessage) {
      const resolved = chrome.i18n.getMessage(key);
      if (resolved) return resolved;
    }
  } catch {
  }
  return fallback || key;
}