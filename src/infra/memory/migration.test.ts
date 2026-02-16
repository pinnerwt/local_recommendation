import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../test-utils/setup.ts';
import { closeDatabase, resetDatabaseInstance, count, getAll, put } from './db.ts';
import { migrateFromChromeStorage } from './migration.ts';
import {
  userSignals,
  recommendationHistory,
  userEmbedding,
  feedbackScores,
  trendingContent,
  memoryBackend,
} from '../storage/settings.ts';
import type { UserSignal } from '../messaging/contracts.ts';
import type { HistoryEntry, TrendingItem } from '../recommendation/candidate-gen.ts';

beforeEach(async () => {
  closeDatabase();
  resetDatabaseInstance();
  globalThis.indexedDB = new IDBFactory();
  await memoryBackend.setValue('indexeddb');
  await userSignals.setValue([]);
  await recommendationHistory.setValue([]);
  await userEmbedding.setValue(undefined);
  await feedbackScores.setValue({});
  await trendingContent.setValue([]);
});

describe('signal migration', () => {
  it('migrates signals from chrome.storage to IndexedDB', async () => {
    const signals: UserSignal[] = [
      { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: 1000 },
      { type: 'click', url: 'https://b.com', domain: 'b.com', value: 1, timestamp: 2000 },
    ];
    await userSignals.setValue(signals);

    await migrateFromChromeStorage();

    expect(await count('signals')).toBe(2);
    expect(await userSignals.getValue()).toEqual([]);
  });
});

describe('history migration', () => {
  it('migrates history from chrome.storage to IndexedDB', async () => {
    const entries: HistoryEntry[] = [
      { url: 'https://a.com', title: 'A', domain: 'a.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: 1000 },
    ];
    await recommendationHistory.setValue(entries);

    await migrateFromChromeStorage();

    expect(await count('history')).toBe(1);
    const all = await getAll('history');
    expect(all[0]!.url).toBe('https://a.com');
    expect(all[0]!.updatedAt).toBeGreaterThan(0);
    expect(await recommendationHistory.getValue()).toEqual([]);
  });
});

describe('embedding migration', () => {
  it('migrates embedding from chrome.storage to IndexedDB', async () => {
    await userEmbedding.setValue({ javascript: 0.8, react: 0.6 });

    await migrateFromChromeStorage();

    expect(await count('embeddings')).toBe(1);
    const all = await getAll('embeddings');
    expect(all[0]!.vector.javascript).toBe(0.8);
    expect(await userEmbedding.getValue()).toBeNull();
  });
});

describe('feedback migration', () => {
  it('migrates feedback scores from chrome.storage to IndexedDB', async () => {
    await feedbackScores.setValue({ tech: 0.5, news: -0.3 });

    await migrateFromChromeStorage();

    expect(await count('feedback')).toBe(2);
    expect(await feedbackScores.getValue()).toEqual({});
  });
});

describe('idempotency', () => {
  it('skips migration if IndexedDB store already has data', async () => {
    await put('signals', {
      type: 'dwell',
      url: 'https://existing.com',
      domain: 'existing.com',
      value: 1000,
      timestamp: 1000,
    });

    const signals: UserSignal[] = [
      { type: 'click', url: 'https://new.com', domain: 'new.com', value: 1, timestamp: 2000 },
    ];
    await userSignals.setValue(signals);

    await migrateFromChromeStorage();

    expect(await count('signals')).toBe(1);
    expect((await userSignals.getValue()).length).toBe(1);
  });
});

describe('backend flag', () => {
  it('skips migration when backend is chrome-storage', async () => {
    await memoryBackend.setValue('chrome-storage');
    const signals: UserSignal[] = [
      { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: 1000 },
    ];
    await userSignals.setValue(signals);

    await migrateFromChromeStorage();

    expect(await count('signals')).toBe(0);
    expect((await userSignals.getValue()).length).toBe(1);
  });
});

describe('migration failure', () => {
  it('preserves chrome.storage source when IndexedDB write fails', async () => {
    const signals: UserSignal[] = [
      { type: 'dwell', url: 'https://a.com', domain: 'a.com', value: 5000, timestamp: 1000 },
    ];
    await userSignals.setValue(signals);

    closeDatabase();
    resetDatabaseInstance();
    const brokenFactory = {
      open: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
      deleteDatabase: () => ({ result: undefined, readyState: 'done' as IDBRequestReadyState, error: null, source: null, transaction: null, onsuccess: null, onerror: null, onblocked: null, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => true }),
      databases: async () => [],
      cmp: () => 0,
    };
    globalThis.indexedDB = brokenFactory as unknown as IDBFactory;

    await migrateFromChromeStorage();

    globalThis.indexedDB = new IDBFactory();
    closeDatabase();
    resetDatabaseInstance();

    const remaining = await userSignals.getValue();
    expect(remaining.length).toBe(1);
  });
});

describe('trending content migration', () => {
  it('migrates trending content from chrome.storage to IndexedDB', async () => {
    const items: TrendingItem[] = [
      { url: 'https://a.com', title: 'A', domain: 'a.com', topics: ['tech'] },
      { url: 'https://b.com', title: 'B', domain: 'b.com', topics: ['news'] },
    ];
    await trendingContent.setValue(items);

    await migrateFromChromeStorage();

    expect(await count('trendingContent')).toBe(2);
    const all = await getAll('trendingContent');
    expect(all[0]!.url).toBe('https://a.com');
    expect(all[0]!.addedAt).toBeGreaterThan(0);
    expect(await trendingContent.getValue()).toEqual([]);
  });
});

describe('topicPreferences to vectorEntries migration', () => {
  it('migrates topicPreferences to vectorEntries on startup', async () => {
    await put('topicPreferences', { topic: 'react', weight: 0.8, embedding: [0.1, 0.2, 0.3], modelId: 'all-MiniLM-L6-v2', updatedAt: 1000 });
    await put('topicPreferences', { topic: 'typescript', weight: -0.5, embedding: [0.4, 0.5, 0.6], modelId: 'all-MiniLM-L6-v2', updatedAt: 2000 });

    await migrateFromChromeStorage();

    expect(await count('vectorEntries')).toBe(2);
    const all = await getAll('vectorEntries');
    const react = all.find((e: { metadata: { label: string } }) => e.metadata.label === 'react');
    expect(react).toBeDefined();
    expect(react!.metadata.weight).toBe(0.8);
    expect(react!.embedding).toEqual([0.1, 0.2, 0.3]);
    expect(react!.metadata.modelId).toBe('all-MiniLM-L6-v2');
    expect(react!.metadata.lastSeen).toBe(1000);
    expect(react!.id).toBeDefined();
  });

  it('skips migration if vectorEntries already has data', async () => {
    await put('vectorEntries', { id: 'existing-id', embedding: [0.9], metadata: { label: 'existing', weight: 0.5, domain: '', lastSeen: Date.now(), modelId: 'all-MiniLM-L6-v2' } });
    await put('topicPreferences', { topic: 'react', weight: 0.8, embedding: [0.1, 0.2, 0.3], modelId: 'all-MiniLM-L6-v2', updatedAt: 1000 });

    await migrateFromChromeStorage();

    expect(await count('vectorEntries')).toBe(1);
    const all = await getAll('vectorEntries');
    expect(all[0]!.id).toBe('existing-id');
  });

  it('skips migration if topicPreferences is empty', async () => {
    await migrateFromChromeStorage();

    expect(await count('vectorEntries')).toBe(0);
  });
});

describe('empty source', () => {
  it('does nothing when chrome.storage is empty', async () => {
    await migrateFromChromeStorage();
    expect(await count('signals')).toBe(0);
    expect(await count('history')).toBe(0);
    expect(await count('embeddings')).toBe(0);
    expect(await count('feedback')).toBe(0);
    expect(await count('trendingContent')).toBe(0);
  });
});
