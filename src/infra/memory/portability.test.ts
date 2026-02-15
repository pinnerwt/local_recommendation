import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../test-utils/setup.ts';
import { closeDatabase, resetDatabaseInstance, put, count, getAll } from './db.ts';
import { resetFallback } from './fallback.ts';
import { exportAllData, importData, deleteAllData, type ExportedData } from './portability.ts';

beforeEach(() => {
  closeDatabase();
  resetDatabaseInstance();
  resetFallback();
  globalThis.indexedDB = new IDBFactory();
});

describe('exportAllData', () => {
  it('exports all stores with meta header', async () => {
    const now = Date.now();
    await put('signals', { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: now });
    await put('history', { url: 'https://a.com', title: 'A', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: now, updatedAt: now });

    const exported = await exportAllData();

    expect(exported._meta).toBeDefined();
    expect(exported._meta.version).toBe(1);
    expect(exported._meta.schemaVersion).toBe(1);
    expect(typeof exported._meta.exportedAt).toBe('string');
    expect(exported._meta.counts.signals).toBe(1);
    expect(exported._meta.counts.history).toBe(1);
    expect(exported.signals).toHaveLength(1);
    expect(exported.history).toHaveLength(1);
  });

  it('exports empty stores', async () => {
    const exported = await exportAllData();

    expect(exported._meta.counts.signals).toBe(0);
    expect(exported.signals).toHaveLength(0);
  });
});

describe('importData', () => {
  it('imports selected stores only', async () => {
    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, exportedAt: new Date().toISOString(), counts: { signals: 1, history: 1, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0 } },
      signals: [{ type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: Date.now() }],
      history: [{ url: 'https://a.com', title: 'A', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: Date.now(), updatedAt: Date.now() }],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [],
    };

    await importData(data, ['signals']);

    expect(await count('signals')).toBe(1);
    expect(await count('history')).toBe(0);
  });

  it('merges history by upserting on url', async () => {
    const now = Date.now();
    await put('history', { url: 'https://a.com', title: 'Old', domain: 'a.com', topics: ['tech'], dwellMs: 3000, scrollDepth: 50, visitCount: 1, lastVisit: now - 1000, updatedAt: now - 1000 });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, exportedAt: new Date(now).toISOString(), counts: { signals: 0, history: 1, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0 } },
      signals: [],
      history: [{ url: 'https://a.com', title: 'New', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 2, lastVisit: now, updatedAt: now }],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [],
    };

    await importData(data, ['history']);

    expect(await count('history')).toBe(1);
    const all = await getAll('history');
    expect(all[0]!.title).toBe('New');
  });

  it('rejects invalid format', async () => {
    const invalid = { foo: 'bar' } as unknown as ExportedData;
    await expect(importData(invalid, ['signals'])).rejects.toThrow();
  });
});

describe('deleteAllData', () => {
  it('clears all IndexedDB stores', async () => {
    const now = Date.now();
    await put('signals', { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: now });
    await put('history', { url: 'https://a.com', title: 'A', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: now, updatedAt: now });

    await deleteAllData(false);

    expect(await count('signals')).toBe(0);
    expect(await count('history')).toBe(0);
  });

  it('calls remote delete when includeCloud is true', async () => {
    let remoteCalled = false;
    await deleteAllData(true, async () => {
      remoteCalled = true;
    });

    expect(remoteCalled).toBe(true);
  });
});
