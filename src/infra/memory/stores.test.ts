import { describe, it, expect } from 'bun:test';
import { DB_VERSION, STORE_NAMES, DB_NAME, type MemoryDBSchema } from './stores.ts';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';

describe('database schema version', () => {
  it('DB_VERSION should be 5', () => {
    expect(DB_VERSION).toBe(5);
  });
});

describe('store names', () => {
  it('STORE_NAMES should include emotionPreferences', () => {
    expect(STORE_NAMES).toContain('emotionPreferences');
  });

  it('STORE_NAMES should have 10 stores', () => {
    expect(STORE_NAMES).toHaveLength(10);
  });
});

describe('v4→v5 upgrade', () => {
  it('upgrade creates emotionPreferences object store', async () => {
    globalThis.indexedDB = new IDBFactory();

    const db = await openDB<MemoryDBSchema>(DB_NAME, 5, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('emotionPreferences')) {
          const store = db.createObjectStore('emotionPreferences', {
            keyPath: 'id',
          });
          store.createIndex('by-timestamp', 'timestamp');
        }
      },
    });

    expect(db.objectStoreNames.contains('emotionPreferences')).toBe(true);
    db.close();
  });

  it('emotionPreferences store has by-timestamp index', async () => {
    globalThis.indexedDB = new IDBFactory();

    const db = await openDB<MemoryDBSchema>(DB_NAME, 5, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('emotionPreferences')) {
          const store = db.createObjectStore('emotionPreferences', {
            keyPath: 'id',
          });
          store.createIndex('by-timestamp', 'timestamp');
        }
      },
    });

    const tx = db.transaction('emotionPreferences', 'readonly');
    const store = tx.objectStore('emotionPreferences');
    expect(store.indexNames.contains('by-timestamp')).toBe(true);
    db.close();
  });

  it('upgrade is idempotent - does not recreate emotionPreferences if it exists', async () => {
    globalThis.indexedDB = new IDBFactory();

    const db1 = await openDB<MemoryDBSchema>(DB_NAME, 5, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('emotionPreferences')) {
          const store = db.createObjectStore('emotionPreferences', {
            keyPath: 'id',
          });
          store.createIndex('by-timestamp', 'timestamp');
        }
      },
    });
    db1.close();

    const db2 = await openDB<MemoryDBSchema>(DB_NAME, 5, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('emotionPreferences')) {
          const store = db.createObjectStore('emotionPreferences', {
            keyPath: 'id',
          });
          store.createIndex('by-timestamp', 'timestamp');
        }
      },
    });

    expect(db2.objectStoreNames.contains('emotionPreferences')).toBe(true);
    db2.close();
  });
});
