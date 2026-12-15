export function t(
  key: string,
  fallback = '',
  substitutions?: string | string[]
): string {
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n?.getMessage) {
      const resolved = chrome.i18n.getMessage(key, substitutions);
      if (resolved) return resolved;
    }
  } catch {
  }

  let output = fallback || key;
  if (substitutions !== undefined) {
    const list = Array.isArray(substitutions) ? substitutions : [substitutions];
    list.forEach((value, idx) => {
      output = output.replaceAll(`$${idx + 1}`, value);
    });
  }
  return output;
}