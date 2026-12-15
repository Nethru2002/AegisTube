import { SponsorSegment } from './types';

const DB_NAME = 'AegisTubeDatabase';
const STORE_NAME = 'sponsor_segments';
const DB_VERSION = 2;

interface SegmentCacheRecord {
  cacheKey: string;
  segments: SponsorSegment[];
  expiresAt: number;
  lastAccessedAt: number;
}

export class IndexedDBCache {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private readonly maxRecords: number;

  constructor(maxRecords = 2500) {
    this.maxRecords = maxRecords;
  }

  private isSupported(): boolean {
    return typeof indexedDB !== 'undefined';
  }

  private openDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'cacheKey' });
          store.createIndex('expiresAt', 'expiresAt', { unique: false });
          store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
        } else if (request.transaction) {
          const store = request.transaction.objectStore(STORE_NAME);
          if (!store.indexNames.contains('expiresAt')) {
            store.createIndex('expiresAt', 'expiresAt', { unique: false });
          }
          if (!store.indexNames.contains('lastAccessedAt')) {
            store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
          }
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          this.dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error);
      };
    });

    return this.dbPromise;
  }

  public async get(cacheKey: string): Promise<SponsorSegment[] | null> {
    if (!this.isSupported()) return null;

    try {
      const db = await this.openDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(cacheKey);

        req.onsuccess = () => {
          const record = req.result as SegmentCacheRecord | undefined;
          if (!record) {
            resolve(null);
            return;
          }
          if (record.expiresAt <= Date.now()) {
            store.delete(cacheKey);
            resolve(null);
            return;
          }
          record.lastAccessedAt = Date.now();
          store.put(record);
          resolve(record.segments);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  public async set(cacheKey: string, segments: SponsorSegment[], ttlMs: number): Promise<void> {
    if (!this.isSupported()) return;

    try {
      const db = await this.openDB();
      const now = Date.now();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const record: SegmentCacheRecord = {
          cacheKey,
          segments,
          expiresAt: now + ttlMs,
          lastAccessedAt: now
        };
        const req = store.put(record);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      await this.enforceCapacity(db);
    } catch {
    }
  }

  public async deleteByPrefix(prefix: string): Promise<void> {
    if (!this.isSupported()) return;

    try {
      const db = await this.openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`);
        const cursorReq = store.openCursor(range);

        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          } else {
            resolve();
          }
        };
        cursorReq.onerror = () => reject(cursorReq.error);
      });
    } catch {
    }
  }

  public async pruneExpired(): Promise<number> {
    if (!this.isSupported()) return 0;

    try {
      const db = await this.openDB();
      const now = Date.now();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const index = store.index('expiresAt');
        const range = IDBKeyRange.upperBound(now);
        let removed = 0;

        const cursorReq = index.openCursor(range);
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            cursor.delete();
            removed += 1;
            cursor.continue();
          } else {
            resolve(removed);
          }
        };
        cursorReq.onerror = () => reject(cursorReq.error);
      });
    } catch {
      return 0;
    }
  }

  public async clear(): Promise<void> {
    if (!this.isSupported()) return;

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

  private async enforceCapacity(db: IDBDatabase): Promise<void> {
    const count = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    if (count <= this.maxRecords) return;

    const toDelete = count - this.maxRecords;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const index = tx.objectStore(STORE_NAME).index('lastAccessedAt');
      let deleted = 0;
      const cursorReq = index.openCursor();

      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor && deleted < toDelete) {
          cursor.delete();
          deleted += 1;
          cursor.continue();
        } else {
          resolve();
        }
      };
      cursorReq.onerror = () => reject(cursorReq.error);
    });
  }
}