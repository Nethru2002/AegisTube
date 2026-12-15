const AD_SEGMENT_MARKERS = [
  '&oad=',
  '?oad=',
  'ctier=l',
  '/pagead/',
  'doubleclick',
  'ad_type=',
  'adformat='
] as const;

const AD_DATERANGE_PATTERN = /(?:SCTE35-OUT|com\.apple\.hls\.interstitial|X-ASSET-URI=.*ad)/i;
const AD_PERIOD_PATTERN = /(?:preroll|midroll|postroll|scte35|doubleclick|pagead|[?&]oad=|\/ad[_-])/i;

export function stripHlsManifest(raw: string): { text: string; strippedSegments: number } {
  if (!raw.includes('#EXTM3U')) {
    return { text: raw, strippedSegments: 0 };
  }

  const lines = raw.split(/\r?\n/);
  const output: string[] = [];
  let inCueAd = false;
  let pendingMeta: string[] = [];
  let strippedSegments = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) continue;

    if (trimmed.startsWith('#EXT-X-CUE-OUT')) {
      inCueAd = true;
      pendingMeta = [];
      continue;
    }

    if (trimmed.startsWith('#EXT-X-CUE-IN')) {
      inCueAd = false;
      pendingMeta = [];
      continue;
    }

    if (trimmed.startsWith('#EXT-X-DATERANGE') && AD_DATERANGE_PATTERN.test(trimmed)) {
      strippedSegments += 1;
      continue;
    }

    if (inCueAd) {
      if (!trimmed.startsWith('#')) {
        strippedSegments += 1;
      }
      continue;
    }

    if (trimmed.startsWith('#EXTINF:') || trimmed.startsWith('#EXT-X-DISCONTINUITY')) {
      pendingMeta.push(line);
      continue;
    }

    if (!trimmed.startsWith('#')) {
      const lowerUrl = trimmed.toLowerCase();
      const isAdUrl = AD_SEGMENT_MARKERS.some((m) => lowerUrl.includes(m));
      if (isAdUrl) {
        strippedSegments += 1;
        pendingMeta = [];
        continue;
      }
      output.push(...pendingMeta, line);
      pendingMeta = [];
      continue;
    }

    if (pendingMeta.length > 0) {
      output.push(...pendingMeta);
      pendingMeta = [];
    }
    output.push(line);
  }

  return {
    text: output.join('\n'),
    strippedSegments
  };
}

export function stripDashManifest(raw: string): { text: string; strippedPeriods: number } {
  if (!raw.includes('<MPD')) {
    return { text: raw, strippedPeriods: 0 };
  }

  let strippedPeriods = 0;

  if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(raw, 'application/xml');
      if (!doc.querySelector('parsererror')) {
        const periods = Array.from(doc.getElementsByTagName('Period'));
        for (const period of periods) {
          const id = period.getAttribute('id') ?? '';
          const inner = period.textContent ?? '';
          const hasEventStream = period.getElementsByTagName('EventStream').length > 0;
          if (
            (periods.length > 1 && (AD_PERIOD_PATTERN.test(id) || hasEventStream)) ||
            AD_PERIOD_PATTERN.test(inner)
          ) {
            period.remove();
            strippedPeriods += 1;
          }
        }

        const eventStreams = Array.from(doc.getElementsByTagName('EventStream'));
        for (const stream of eventStreams) {
          const scheme = stream.getAttribute('schemeIdUri') ?? '';
          if (AD_PERIOD_PATTERN.test(scheme)) {
            stream.remove();
            strippedPeriods += 1;
          }
        }

        if (strippedPeriods > 0) {
          return {
            text: new XMLSerializer().serializeToString(doc),
            strippedPeriods
          };
        }
        return { text: raw, strippedPeriods: 0 };
      }
    } catch {
    }
  }

  const periodRegex = /<Period\b([^>]*)>[\s\S]*?<\/Period>/gi;
  const cleaned = raw.replace(periodRegex, (fullBlock, attrs: string) => {
    if (AD_PERIOD_PATTERN.test(attrs) || AD_PERIOD_PATTERN.test(fullBlock)) {
      strippedPeriods += 1;
      return '';
    }
    return fullBlock;
  });

  return {
    text: cleaned,
    strippedPeriods
  };
}