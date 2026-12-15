import { PRUNE_OBJECT_KEYS, PRUNE_RENDERER_KEYS } from '@/shared/constants';

export interface PruneResult {
  data: unknown;
  removedCount: number;
  channelId: string | null;
  channelName: string | null;
}

const PRUNE_KEY_SET = new Set<string>(PRUNE_OBJECT_KEYS);
const RENDERER_KEY_SET = new Set<string>(PRUNE_RENDERER_KEYS);

function hasAdRenderer(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const record = item as Record<string, unknown>;

  for (const rendererKey of RENDERER_KEY_SET) {
    if (rendererKey in record) {
      return true;
    }
  }

  const richItem = record.richItemRenderer as Record<string, unknown> | undefined;
  if (richItem?.content && typeof richItem.content === 'object') {
    const content = richItem.content as Record<string, unknown>;
    for (const rendererKey of RENDERER_KEY_SET) {
      if (rendererKey in content) {
        return true;
      }
    }
  }

  return false;
}

export function pruneYouTubePayload(root: unknown): PruneResult {
  if (!root || typeof root !== 'object') {
    return { data: root, removedCount: 0, channelId: null, channelName: null };
  }

  const seen = new WeakSet<object>();
  let removedCount = 0;
  let channelId: string | null = null;
  let channelName: string | null = null;

  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (seen.has(node)) return;
    seen.add(node);

    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i -= 1) {
        if (hasAdRenderer(node[i])) {
          node.splice(i, 1);
          removedCount += 1;
        } else {
          visit(node[i]);
        }
      }
      return;
    }

    const record = node as Record<string, unknown>;

    if (!channelId && typeof record.channelId === 'string' && record.channelId.startsWith('UC')) {
      channelId = record.channelId;
    }
    if (!channelName && typeof record.author === 'string' && record.author.length > 0) {
      channelName = record.author;
    }

    if (
      'auxiliaryUi' in record &&
      record.auxiliaryUi &&
      typeof record.auxiliaryUi === 'object'
    ) {
      const aux = record.auxiliaryUi as Record<string, unknown>;
      if (
        aux.messageRenderers &&
        typeof aux.messageRenderers === 'object' &&
        'enforcementMessageViewModel' in (aux.messageRenderers as Record<string, unknown>)
      ) {
        delete (aux.messageRenderers as Record<string, unknown>).enforcementMessageViewModel;
        removedCount += 1;
      }
    }

    for (const key of Object.keys(record)) {
      if (key === 'auxiliaryUi') continue;

      if (PRUNE_KEY_SET.has(key)) {
        const val = record[key];
        if (Array.isArray(val)) {
          if (val.length > 0) {
            removedCount += val.length;
            record[key] = [];
          }
        } else if (val !== undefined) {
          delete record[key];
          removedCount += 1;
        }
        continue;
      }

      if (RENDERER_KEY_SET.has(key)) {
        delete record[key];
        removedCount += 1;
        continue;
      }

      visit(record[key]);
    }
  };

  visit(root);
  return { data: root, removedCount, channelId, channelName };
}