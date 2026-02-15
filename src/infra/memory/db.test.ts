import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../../src/test-utils/setup.ts';
import {
  openDatabase,
  closeDatabase,
  resetDatabaseInstance,
  put,
  get,
  del,
  bulkPut,
  clear,
  count,
  getAll,
} from './db.ts';
import { DB_NAME, STORE_NAMES } from './stores.ts';
import type {
  SignalRecord,
  HistoryRecord,
  FeedbackRecord,
  EmbeddingRecord,
} from './stores.ts';

beforeEach(() => {
  closeDatabase();
  resetDatabaseInstance();
  globalThis.indexedDB = new IDBFactory();
});

describe('database initialization', () => {
  it('creates database with all object stores on first run', async () => {
    const db = await openDatabase();
    for (const name of STORE_NAMES) {
      expect(db.objectStoreNames.contains(name)).toBe(true);
    }
  });

  it('creates signals store with correct indices', async () => {
    const db = await openDatabase();
    const tx = db.transaction('signals', 'readonly');
    const store = tx.objectStore('signals');
    expect(store.indexNames.contains('by-timestamp')).toBe(true);
    expect(store.indexNames.contains('by-domain')).toBe(true);
    expect(store.indexNames.contains('by-domain-timestamp')).toBe(true);
  });

  it('creates history store with correct indices', async () => {
    const db = await openDatabase();
    const tx = db.transaction('history', 'readonly');
    const store = tx.objectStore('history');
    expect(store.indexNames.contains('by-lastVisit')).toBe(true);
    expect(store.indexNames.contains('by-domain')).toBe(true);
    expect(store.indexNames.contains('by-updatedAt')).toBe(true);
  });

  it('creates feedback store with correct indices', async () => {
    const db = await openDatabase();
    const tx = db.transaction('feedback', 'readonly');
    const store = tx.objectStore('feedback');
    expect(store.indexNames.contains('by-timestamp')).toBe(true);
    expect(store.indexNames.contains('by-updatedAt')).toBe(true);
  });

  it('creates embeddings store with correct indices', async () => {
    const db = await openDatabase();
    const tx = db.transaction('embeddings', 'readonly');
    const store = tx.objectStore('embeddings');
    expect(store.indexNames.contains('by-createdAt')).toBe(true);
    expect(store.indexNames.contains('by-updatedAt')).toBe(true);
  });

  it('returns same instance on repeated calls', async () => {
    const db1 = await openDatabase();
    const db2 = await openDatabase();
    expect(db1).toBe(db2);
  });

  it('logs error and throws on initialization failure', async () => {
    closeDatabase();
    resetDatabaseInstance();
    const brokenFactory = {
      open: () => {
        throw new DOMException('Simulated corruption', 'InvalidStateError');
      },
      deleteDatabase: () => ({ result: undefined, readyState: 'done' as IDBRequestReadyState, error: null, source: null, transaction: null, onsuccess: null, onerror: null, onblocked: null, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }),
      databases: async () => [],
      cmp: () => 0,
    };
    globalThis.indexedDB = brokenFactory as unknown as IDBFactory;

    await expect(openDatabase()).rejects.toThrow();
  });
});

describe('CRUD operations', () => {
  it('put inserts a new signal record with auto-incremented key', async () => {
    const signal: SignalRecord = {
      type: 'dwell',
      url: 'https://example.com',
      domain: 'example.com',
      value: 5000,
      timestamp: Date.now(),
    };
    const key = await put('signals', signal);
    expect(key).toBe(1);

    const retrieved = await get('signals', key);
    expect(retrieved?.type).toBe('dwell');
    expect(retrieved?.url).toBe('https://example.com');
  });

  it('put upserts a history record by URL key', async () => {
    const entry: HistoryRecord = {
      url: 'https://example.com/page',
      title: 'Test Page',
      domain: 'example.com',
      topics: ['testing'],
      dwellMs: 10000,
      scrollDepth: 80,
      visitCount: 1,
      lastVisit: Date.now(),
      updatedAt: Date.now(),
    };
    await put('history', entry);

    const updated = { ...entry, visitCount: 2, title: 'Updated Page' };
    await put('history', updated);

    const retrieved = await get('history', 'https://example.com/page');
    expect(retrieved?.visitCount).toBe(2);
    expect(retrieved?.title).toBe('Updated Page');
  });

  it('get returns undefined for non-existent key', async () => {
    const result = await get('signals', 999);
    expect(result).toBeUndefined();
  });

  it('del removes a record by primary key', async () => {
    const signal: SignalRecord = {
      type: 'click',
      url: 'https://example.com',
      domain: 'example.com',
      value: 1,
      timestamp: Date.now(),
    };
    const key = await put('signals', signal);
    await del('signals', key);
    const result = await get('signals', key);
    expect(result).toBeUndefined();
  });

  it('del succeeds silently for non-existent key', async () => {
    await del('signals', 999);
  });

  it('bulkPut writes multiple records in a single transaction', async () => {
    const signals: SignalRecord[] = Array.from({ length: 10 }, (_, i) => ({
      type: 'dwell' as const,
      url: `https://example.com/${i}`,
      domain: 'example.com',
      value: i * 1000,
      timestamp: Date.now() + i,
    }));
    await bulkPut('signals', signals);
    const total = await count('signals');
    expect(total).toBe(10);
  });

  it('clear removes all records from a store', async () => {
    await put('signals', {
      type: 'click',
      url: 'https://a.com',
      domain: 'a.com',
      value: 1,
      timestamp: Date.now(),
    });
    await put('signals', {
      type: 'scroll',
      url: 'https://b.com',
      domain: 'b.com',
      value: 50,
      timestamp: Date.now(),
    });
    expect(await count('signals')).toBe(2);

    await clear('signals');
    expect(await count('signals')).toBe(0);
  });

  it('getAll returns all records from a store', async () => {
    await put('signals', {
      type: 'click',
      url: 'https://a.com',
      domain: 'a.com',
      value: 1,
      timestamp: 1000,
    });
    await put('signals', {
      type: 'scroll',
      url: 'https://b.com',
      domain: 'b.com',
      value: 50,
      timestamp: 2000,
    });
    const all = await getAll('signals');
    expect(all).toHaveLength(2);
  });

  it('count returns 0 for empty store', async () => {
    expect(await count('signals')).toBe(0);
  });
});

describe('embedding records with auto-increment version', () => {
  it('stores embeddings with auto-incrementing version keys', async () => {
    const e1: EmbeddingRecord = {
      vector: { javascript: 0.8, react: 0.6 },
      createdAt: Date.now(),
      signalCount: 100,
      updatedAt: Date.now(),
    };
    const e2: EmbeddingRecord = {
      vector: { javascript: 0.9, node: 0.5 },
      createdAt: Date.now() + 1000,
      signalCount: 150,
      updatedAt: Date.now() + 1000,
    };
    const k1 = await put('embeddings', e1);
    const k2 = await put('embeddings', e2);
    expect(k1).toBe(1);
    expect(k2).toBe(2);

    const retrieved = await get('embeddings', k2);
    expect(retrieved?.vector.node).toBe(0.5);
    expect(retrieved?.signalCount).toBe(150);
  });
});

describe('multi-store transactions', () => {
  it('transaction aborts on error and persists no changes', async () => {
    const db = await openDatabase();
    const tx = db.transaction(['signals', 'history'], 'readwrite');
    const signalStore = tx.objectStore('signals');
    const putRequest = signalStore.put({
      type: 'dwell',
      url: 'https://rollback.com',
      domain: 'rollback.com',
      value: 1000,
      timestamp: Date.now(),
    });
    tx.abort();
    await Promise.allSettled([putRequest, tx.done]);

    expect(await count('signals')).toBe(0);
  });

  it('atomic commit across signals and history', async () => {
    const db = await openDatabase();
    const tx = db.transaction(['signals', 'history'], 'readwrite');
    const signalStore = tx.objectStore('signals');
    const historyStore = tx.objectStore('history');

    signalStore.put({
      type: 'dwell',
      url: 'https://example.com',
      domain: 'example.com',
      value: 5000,
      timestamp: Date.now(),
    });

    historyStore.put({
      url: 'https://example.com',
      title: 'Example',
      domain: 'example.com',
      topics: ['test'],
      dwellMs: 5000,
      scrollDepth: 80,
      visitCount: 1,
      lastVisit: Date.now(),
      updatedAt: Date.now(),
    });

    await tx.done;

    expect(await count('signals')).toBe(1);
    expect(await count('history')).toBe(1);
  });
});
