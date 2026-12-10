import { SponsorSegment } from './types';

const DB_NAME = 'AegisTubeDatabase';
const STORE_NAME = 'sponsor_segments';
const DB_VERSION = 1;

export class IndexedDBCache {
  private openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  public async get(cacheKey: string): Promise<SponsorSegment[] | null> {
    try {
      const db = await this.openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(cacheKey);

        req.onsuccess = () => {
          const record = req.result as { segments: SponsorSegment[]; expiresAt: number } | undefined;
          if (!record || record.expiresAt <= Date.now()) {
            resolve(null);
          } else {
            resolve(record.segments);
          }
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  public async set(cacheKey: string, segments: SponsorSegment[], ttlMs: number): Promise<void> {
    try {
      const db = await this.openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put({
          cacheKey,
          segments,
          expiresAt: Date.now() + ttlMs
        });

        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
    }
  }

  public async clear(): Promise<void> {
    try {
      const db = await this.openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.clear();

        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
    }
  }
}