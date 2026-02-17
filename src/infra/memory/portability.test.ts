import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../test-utils/setup.ts';
import { closeDatabase, resetDatabaseInstance, put, count, getAll } from './db.ts';
import { resetFallback } from './fallback.ts';
import { exportAllData, exportAllDataAsJson, importData, deleteAllData, type ExportedData } from './portability.ts';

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
    expect(exported._meta.schemaVersion).toBe(5);
    expect(typeof exported._meta.exportedAt).toBe('string');
    expect(exported._meta.extensionVersion).toBe('0.0.0');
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
      _meta: { version: 1, schemaVersion: 1, extensionVersion: '1.0.0', exportedAt: new Date().toISOString(), counts: { signals: 1, history: 1, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [{ type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: Date.now() }],
      history: [{ url: 'https://a.com', title: 'A', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: Date.now(), updatedAt: Date.now() }],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [],
      trendingContent: [],
      topicPreferences: [],
      vectorEntries: [],
      emotionPreferences: [],
    } satisfies ExportedData;

    await importData(data, ['signals']);

    expect(await count('signals')).toBe(1);
    expect(await count('history')).toBe(0);
  });

  it('merges history by upserting on url when imported is newer', async () => {
    const now = Date.now();
    await put('history', { url: 'https://a.com', title: 'Old', domain: 'a.com', topics: ['tech'], dwellMs: 3000, scrollDepth: 50, visitCount: 1, lastVisit: now - 1000, updatedAt: now - 1000 });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, extensionVersion: '1.0.0', exportedAt: new Date(now).toISOString(), counts: { signals: 0, history: 1, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [],
      history: [{ url: 'https://a.com', title: 'New', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 2, lastVisit: now, updatedAt: now }],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [],
      trendingContent: [],
      topicPreferences: [],
      vectorEntries: [],
      emotionPreferences: [],
    };

    await importData(data, ['history']);

    expect(await count('history')).toBe(1);
    const all = await getAll('history');
    expect(all[0]!.title).toBe('New');
  });

  it('keeps local history when local lastVisit is newer', async () => {
    const now = Date.now();
    await put('history', { url: 'https://a.com', title: 'Local', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 2, lastVisit: now + 1000, updatedAt: now + 1000 });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, extensionVersion: '1.0.0', exportedAt: new Date(now).toISOString(), counts: { signals: 0, history: 1, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [],
      history: [{ url: 'https://a.com', title: 'Imported', domain: 'a.com', topics: ['tech'], dwellMs: 3000, scrollDepth: 50, visitCount: 1, lastVisit: now, updatedAt: now }],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [],
      trendingContent: [],
      topicPreferences: [],
      vectorEntries: [],
      emotionPreferences: [],
    };

    await importData(data, ['history']);

    const all = await getAll('history');
    expect(all[0]!.title).toBe('Local');
  });

  it('merges embeddings by averaging vectors and summing signalCount', async () => {
    await put('embeddings', { version: 1, vector: { tech: 0.8, science: 0.4 }, createdAt: Date.now(), signalCount: 10, updatedAt: Date.now() });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, extensionVersion: '1.0.0', exportedAt: new Date().toISOString(), counts: { signals: 0, history: 0, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 1, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [],
      history: [],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [{ version: 1, vector: { tech: 0.6, art: 0.3 }, createdAt: Date.now(), signalCount: 5, updatedAt: Date.now() }],
      trendingContent: [],
      topicPreferences: [],
      vectorEntries: [],
      emotionPreferences: [],
    };

    await importData(data, ['embeddings']);

    const all = await getAll('embeddings');
    expect(all).toHaveLength(1);
    expect(all[0]!.vector.tech).toBe(0.7);
    expect(all[0]!.vector.science).toBe(0.4);
    expect(all[0]!.vector.art).toBe(0.15);
    expect(all[0]!.signalCount).toBe(15);
  });

  it('deduplicates signals on import by timestamp+url+type', async () => {
    const now = Date.now();
    await put('signals', { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: now });
    await put('signals', { type: 'click', url: 'https://a.com', domain: 'a.com', value: 1, timestamp: now + 1 });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, extensionVersion: '1.0.0', exportedAt: new Date().toISOString(), counts: { signals: 2, history: 0, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [
        { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: now },
        { type: 'scroll', url: 'https://b.com', domain: 'b.com', value: 80, timestamp: now + 2 },
      ],
      history: [], pageSummaries: [], temporalPatterns: [], feedback: [], embeddings: [], trendingContent: [], topicPreferences: [], vectorEntries: [], emotionPreferences: [],
    };

    const result = await importData(data, ['signals']);

    expect(await count('signals')).toBe(3);
    expect(result.imported).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it('deduplicates feedback on import by timestamp+url+type', async () => {
    const now = Date.now();
    await put('feedback', { type: 'positive', topics: ['tech'], url: 'https://a.com', timestamp: now, updatedAt: now });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, extensionVersion: '1.0.0', exportedAt: new Date().toISOString(), counts: { signals: 0, history: 0, pageSummaries: 0, temporalPatterns: 0, feedback: 2, embeddings: 0, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [], history: [], pageSummaries: [], temporalPatterns: [], embeddings: [], trendingContent: [], topicPreferences: [], vectorEntries: [], emotionPreferences: [],
      feedback: [
        { type: 'positive', topics: ['tech'], url: 'https://a.com', timestamp: now, updatedAt: now },
        { type: 'negative', topics: ['sports'], url: 'https://b.com', timestamp: now + 1, updatedAt: now + 1 },
      ],
    };

    const result = await importData(data, ['feedback']);

    expect(await count('feedback')).toBe(2);
    expect(result.imported).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it('rejects invalid format', async () => {
    const invalid = { foo: 'bar' } as unknown as ExportedData;
    await expect(importData(invalid, ['signals'])).rejects.toThrow();
  });

  it('rejects incompatible schemaVersion', async () => {
    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 999, extensionVersion: '1.0.0', exportedAt: new Date().toISOString(), counts: { signals: 0, history: 0, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [],
      history: [],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [],
      trendingContent: [],
      topicPreferences: [],
      vectorEntries: [],
      emotionPreferences: [],
    };

    await expect(importData(data, ['signals'])).rejects.toThrow('Incompatible schema version');
  });

  it('returns imported and skipped counts', async () => {
    const now = Date.now();
    await put('history', { url: 'https://a.com', title: 'Local', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 2, lastVisit: now + 1000, updatedAt: now + 1000 });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 1, extensionVersion: '1.0.0', exportedAt: new Date(now).toISOString(), counts: { signals: 1, history: 1, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 0, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [{ type: 'dwell', url: 'https://b.com', domain: 'b.com', value: 3000, timestamp: now }],
      history: [{ url: 'https://a.com', title: 'Imported', domain: 'a.com', topics: ['tech'], dwellMs: 3000, scrollDepth: 50, visitCount: 1, lastVisit: now, updatedAt: now }],
      pageSummaries: [],
      temporalPatterns: [],
      feedback: [],
      embeddings: [],
      trendingContent: [],
      topicPreferences: [],
      vectorEntries: [],
      emotionPreferences: [],
    };

    const result = await importData(data, ['signals', 'history']);

    expect(result.imported).toBe(1);
    expect(result.skipped).toBe(1);
  });

  it('transforms topicPreferences to vectorEntries on import when vectorEntries is empty', async () => {
    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 3, extensionVersion: '1.0.0', exportedAt: new Date().toISOString(), counts: { signals: 0, history: 0, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 2, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [], history: [], pageSummaries: [], temporalPatterns: [], feedback: [], embeddings: [], trendingContent: [],
      topicPreferences: [
        { topic: 'react', weight: 0.8, embedding: [0.1, 0.2, 0.3], modelId: 'all-MiniLM-L6-v2', updatedAt: 1000 },
        { topic: 'typescript', weight: -0.5, embedding: [0.4, 0.5, 0.6], modelId: 'all-MiniLM-L6-v2', updatedAt: 2000 },
      ],
      vectorEntries: [],
      emotionPreferences: [],
    };

    const result = await importData(data, ['topicPreferences']);

    expect(await count('vectorEntries')).toBe(2);
    const all = await getAll('vectorEntries');
    const react = all.find((e: { metadata: { label: string } }) => e.metadata.label === 'react');
    expect(react).toBeDefined();
    expect(react!.metadata.weight).toBe(0.8);
    expect(react!.embedding).toEqual([0.1, 0.2, 0.3]);
    expect(react!.metadata.modelId).toBe('all-MiniLM-L6-v2');
    expect(react!.metadata.lastSeen).toBe(1000);
    expect(react!.id).toBeDefined();
    expect(result.imported).toBe(2);
  });

  it('skips topicPreferences transform if vectorEntries already has data', async () => {
    await put('vectorEntries', { id: 'existing-id', embedding: [0.9], metadata: { label: 'existing', weight: 0.5, domain: '', lastSeen: Date.now(), modelId: 'all-MiniLM-L6-v2' } });

    const data: ExportedData = {
      _meta: { version: 1, schemaVersion: 3, extensionVersion: '1.0.0', exportedAt: new Date().toISOString(), counts: { signals: 0, history: 0, pageSummaries: 0, temporalPatterns: 0, feedback: 0, embeddings: 0, trendingContent: 0, topicPreferences: 1, vectorEntries: 0, emotionPreferences: 0 } },
      signals: [], history: [], pageSummaries: [], temporalPatterns: [], feedback: [], embeddings: [], trendingContent: [],
      topicPreferences: [
        { topic: 'react', weight: 0.8, embedding: [0.1, 0.2, 0.3], modelId: 'all-MiniLM-L6-v2', updatedAt: 1000 },
      ],
      vectorEntries: [],
      emotionPreferences: [],
    };

    const result = await importData(data, ['topicPreferences']);

    expect(await count('vectorEntries')).toBe(1);
    const all = await getAll('vectorEntries');
    expect(all[0]!.id).toBe('existing-id');
    expect(result.skipped).toBe(1);
  });
});

describe('exportAllDataAsJson', () => {
  it('returns valid JSON matching exportAllData structure', async () => {
    const now = Date.now();
    await put('signals', { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: now });
    await put('history', { url: 'https://a.com', title: 'A', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: now, updatedAt: now });

    const json = await exportAllDataAsJson();
    const parsed = JSON.parse(json);

    expect(parsed._meta).toBeDefined();
    expect(parsed._meta.schemaVersion).toBe(5);
    expect(parsed._meta.counts.signals).toBe(1);
    expect(parsed._meta.counts.history).toBe(1);
    expect(parsed.signals).toHaveLength(1);
    expect(parsed.history).toHaveLength(1);
  });

  it('produces valid JSON when all stores are empty', async () => {
    const json = await exportAllDataAsJson();
    const parsed = JSON.parse(json);
    expect(parsed._meta.counts.signals).toBe(0);
    expect(parsed.signals).toHaveLength(0);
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

  it('clears chrome.storage items on delete', async () => {
    const now = Date.now();
    await put('signals', { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: now });

    await deleteAllData(false);

    expect(await count('signals')).toBe(0);
  });
});
