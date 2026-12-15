export interface SsaiBinaryCue {
  schemeIdUri: string;
  value: string;
  durationSeconds: number;
  id: number;
}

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
const AD_EMSG_PATTERN = /(?:scte35|ad|interstitial|splice|midroll|preroll)/i;

function readCString(
  bytes: Uint8Array,
  start: number,
  end: number
): { text: string; nextOffset: number } | null {
  let cursor = start;
  while (cursor < end && bytes[cursor] !== 0) {
    cursor += 1;
  }
  if (cursor >= end) return null;
  const text = new TextDecoder().decode(bytes.subarray(start, cursor));
  return { text, nextOffset: cursor + 1 };
}

export function parseIsoBmffEmsgCues(
  input: ArrayBufferLike | ArrayBufferView
): SsaiBinaryCue[] {
  const bytes = ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : new Uint8Array(input);

  if (bytes.byteLength < 16) return [];

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cues: SsaiBinaryCue[] = [];
  let offset = 0;

  while (offset + 8 <= bytes.byteLength) {
    let boxSize = view.getUint32(offset, false);
    const boxType = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );

    let headerSize = 8;
    if (boxSize === 1) {
      if (offset + 16 > bytes.byteLength) break;
      const high = view.getUint32(offset + 8, false);
      const low = view.getUint32(offset + 12, false);
      boxSize = high * 4294967296 + low;
      headerSize = 16;
    } else if (boxSize === 0) {
      boxSize = bytes.byteLength - offset;
    }

    if (boxSize < headerSize || offset + boxSize > bytes.byteLength) {
      break;
    }

    if (boxType === 'emsg' && offset + headerSize + 4 <= offset + boxSize) {
      const boxEnd = offset + boxSize;
      const version = bytes[offset + headerSize];
      let cursor = offset + headerSize + 4;

      if (version === 0) {
        const schemeRes = readCString(bytes, cursor, boxEnd);
        if (schemeRes) {
          const valRes = readCString(bytes, schemeRes.nextOffset, boxEnd);
          if (valRes && valRes.nextOffset + 16 <= boxEnd) {
            const timescale = view.getUint32(valRes.nextOffset, false) || 1;
            const duration = view.getUint32(valRes.nextOffset + 8, false);
            const id = view.getUint32(valRes.nextOffset + 12, false);
            if (AD_EMSG_PATTERN.test(schemeRes.text) || AD_EMSG_PATTERN.test(valRes.text)) {
              cues.push({
                schemeIdUri: schemeRes.text,
                value: valRes.text,
                durationSeconds: duration / timescale,
                id
              });
            }
          }
        }
      } else if (version === 1 && cursor + 20 <= boxEnd) {
        const timescale = view.getUint32(cursor, false) || 1;
        const duration = view.getUint32(cursor + 12, false);
        const id = view.getUint32(cursor + 16, false);
        const schemeRes = readCString(bytes, cursor + 20, boxEnd);
        if (schemeRes) {
          const valRes = readCString(bytes, schemeRes.nextOffset, boxEnd);
          const valueText = valRes?.text ?? '';
          if (AD_EMSG_PATTERN.test(schemeRes.text) || AD_EMSG_PATTERN.test(valueText)) {
            cues.push({
              schemeIdUri: schemeRes.text,
              value: valueText,
              durationSeconds: duration / timescale,
              id
            });
          }
        }
      }
    }

    offset += boxSize;
  }

  return cues;
}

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