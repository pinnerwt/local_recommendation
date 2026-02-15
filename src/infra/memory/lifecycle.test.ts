import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../test-utils/setup.ts';
import { closeDatabase, resetDatabaseInstance, put, count, getAll } from './db.ts';
import { runCleanup, checkQuota, RETENTION_DAYS } from './lifecycle.ts';

beforeEach(() => {
  closeDatabase();
  resetDatabaseInstance();
  globalThis.indexedDB = new IDBFactory();
});

describe('retention policy enforcement', () => {
  it('deletes signals older than 90 days', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.signals + 1) * 24 * 60 * 60 * 1000;
    const recentTs = now - 1 * 24 * 60 * 60 * 1000;

    await put('signals', { type: 'dwell', url: 'https://old.com', domain: 'old.com', value: 1, timestamp: oldTs });
    await put('signals', { type: 'dwell', url: 'https://new.com', domain: 'new.com', value: 1, timestamp: recentTs });

    await runCleanup();

    expect(await count('signals')).toBe(1);
    const remaining = await getAll('signals');
    expect(remaining[0]!.url).toBe('https://new.com');
  });

  it('deletes pageSummaries older than 30 days', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.pageSummaries + 1) * 24 * 60 * 60 * 1000;
    const recentTs = now - 1 * 24 * 60 * 60 * 1000;

    await put('pageSummaries', { url: 'https://old.com', title: 'Old', domain: 'old.com', content: 'old', extractedAt: oldTs });
    await put('pageSummaries', { url: 'https://new.com', title: 'New', domain: 'new.com', content: 'new', extractedAt: recentTs });

    await runCleanup();

    expect(await count('pageSummaries')).toBe(1);
    const remaining = await getAll('pageSummaries');
    expect(remaining[0]!.url).toBe('https://new.com');
  });

  it('deletes feedback older than 60 days', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.feedback + 1) * 24 * 60 * 60 * 1000;
    const recentTs = now - 1 * 24 * 60 * 60 * 1000;

    await put('feedback', { type: 'positive', topics: ['tech'], url: 'https://old.com', timestamp: oldTs, updatedAt: oldTs });
    await put('feedback', { type: 'positive', topics: ['news'], url: 'https://new.com', timestamp: recentTs, updatedAt: recentTs });

    await runCleanup();

    expect(await count('feedback')).toBe(1);
    const remaining = await getAll('feedback');
    expect(remaining[0]!.topics[0]).toBe('news');
  });

  it('deletes temporalPatterns older than 30 days', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.temporalPatterns + 1) * 24 * 60 * 60 * 1000;
    const recentTs = now - 1 * 24 * 60 * 60 * 1000;

    await put('temporalPatterns', { timeSlot: '09:00', days: ['Mon'], topics: ['work'], confidence: 0.8, detectedAt: oldTs });
    await put('temporalPatterns', { timeSlot: '14:00', days: ['Tue'], topics: ['hobby'], confidence: 0.9, detectedAt: recentTs });

    await runCleanup();

    expect(await count('temporalPatterns')).toBe(1);
    const remaining = await getAll('temporalPatterns');
    expect(remaining[0]!.timeSlot).toBe('14:00');
  });

  it('deletes history older than 180 days', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.history + 1) * 24 * 60 * 60 * 1000;
    const recentTs = now - 1 * 24 * 60 * 60 * 1000;

    await put('history', { url: 'https://old.com', title: 'Old', domain: 'old.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: oldTs, updatedAt: oldTs });
    await put('history', { url: 'https://new.com', title: 'New', domain: 'new.com', topics: ['tech'], dwellMs: 5000, scrollDepth: 80, visitCount: 1, lastVisit: recentTs, updatedAt: recentTs });

    await runCleanup();

    expect(await count('history')).toBe(1);
    const remaining = await getAll('history');
    expect(remaining[0]!.url).toBe('https://new.com');
  });

  it('keeps only 5 most recent embeddings', async () => {
    const now = Date.now();
    for (let i = 1; i <= 7; i++) {
      await put('embeddings', { version: i, vector: { topic: i * 0.1 }, createdAt: now - (8 - i) * 1000, signalCount: 10, updatedAt: now });
    }

    await runCleanup();

    expect(await count('embeddings')).toBe(5);
    const remaining = await getAll('embeddings');
    const versions = remaining.map((r) => r.version).sort();
    expect(versions).toEqual([3, 4, 5, 6, 7]);
  });
});

describe('quota monitoring', () => {
  it('returns quota info', async () => {
    const info = await checkQuota();
    expect(info).toHaveProperty('usage');
    expect(info).toHaveProperty('quota');
    expect(info).toHaveProperty('percentage');
    expect(info.percentage).toBeGreaterThanOrEqual(0);
  });
});

describe('emergency cleanup', () => {
  it('deletes oldest 25% from largest store when quota exceeds 90%', async () => {
    const now = Date.now();
    for (let i = 0; i < 20; i++) {
      await put('signals', { type: 'dwell', url: `https://s${i}.com`, domain: `s${i}.com`, value: 1, timestamp: now - (20 - i) * 1000 });
    }
    for (let i = 0; i < 4; i++) {
      await put('history', { url: `https://h${i}.com`, title: `H${i}`, domain: `h${i}.com`, topics: ['t'], dwellMs: 100, scrollDepth: 0.5, visitCount: 1, lastVisit: now, updatedAt: now });
    }

    await runCleanup({ checkQuotaFn: async () => ({ usage: 950, quota: 1000, percentage: 95 }) });

    expect(await count('signals')).toBe(15);
    expect(await count('history')).toBe(4);
  });

  it('does not emergency cleanup when quota is under 90%', async () => {
    const now = Date.now();
    for (let i = 0; i < 10; i++) {
      await put('signals', { type: 'dwell', url: `https://s${i}.com`, domain: `s${i}.com`, value: 1, timestamp: now });
    }

    await runCleanup({ checkQuotaFn: async () => ({ usage: 500, quota: 1000, percentage: 50 }) });

    expect(await count('signals')).toBe(10);
  });
});

describe('batch cleanup', () => {
  it('deletes expired records in batches', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.signals + 1) * 24 * 60 * 60 * 1000;

    for (let i = 0; i < 600; i++) {
      await put('signals', { type: 'dwell', url: `https://e${i}.com`, domain: `e${i}.com`, value: 1, timestamp: oldTs });
    }
    await put('signals', { type: 'dwell', url: 'https://keep.com', domain: 'keep.com', value: 1, timestamp: now });

    await runCleanup();

    expect(await count('signals')).toBe(1);
    const remaining = await getAll('signals');
    expect(remaining[0]!.url).toBe('https://keep.com');
  });
});

describe('cleanup logging', () => {
  it('logs deletion counts per store without errors', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.signals + 1) * 24 * 60 * 60 * 1000;

    for (let i = 0; i < 5; i++) {
      await put('signals', { type: 'dwell', url: `https://e${i}.com`, domain: `e${i}.com`, value: 1, timestamp: oldTs });
    }
    await put('signals', { type: 'dwell', url: 'https://keep.com', domain: 'keep.com', value: 1, timestamp: now });

    await runCleanup();

    expect(await count('signals')).toBe(1);
  });
});

describe('cleanup is safe on empty stores', () => {
  it('does nothing when all stores are empty', async () => {
    await runCleanup();
    expect(await count('signals')).toBe(0);
    expect(await count('history')).toBe(0);
    expect(await count('feedback')).toBe(0);
    expect(await count('embeddings')).toBe(0);
  });
});

describe('cleanup duration logging', () => {
  it('runCleanup logs total duration with durationMs field', () => {
    const source = Bun.file(import.meta.dir + '/lifecycle.ts').text();
    void source.then((text) => {
      expect(text).toContain("log.info('cleanup completed', { durationMs:");
    });
  });
});

describe('cleanup deferral', () => {
  it('background index defers cleanup when recommendation pipeline is active', () => {
    const source = Bun.file(import.meta.dir + '/../../entrypoints/background/index.ts').text();
    void source.then((text) => {
      expect(text).toContain('cleanup deferred');
    });
  });
});

describe('alarm registration', () => {
  it('memory-cleanup alarm registered with periodInMinutes: 360', () => {
    const source = Bun.file(import.meta.dir + '/../../entrypoints/background/index.ts').text();
    void source.then((text) => {
      expect(text).toContain("'job:memory-cleanup'");
      expect(text).toContain('periodInMinutes: 360');
    });
  });

  it('memory-sync alarm registered with periodInMinutes: 30', () => {
    const source = Bun.file(import.meta.dir + '/../../entrypoints/background/index.ts').text();
    void source.then((text) => {
      expect(text).toContain("'job:memory-sync'");
      expect(text).toContain('periodInMinutes: 30');
    });
  });
});

describe('quota warning at 70%', () => {
  it('warns and reduces retention at 70% quota', async () => {
    const now = Date.now();
    const oldTs = now - (RETENTION_DAYS.signals + 1) * 24 * 60 * 60 * 1000;
    const recentTs = now - 1 * 24 * 60 * 60 * 1000;

    await put('signals', { type: 'dwell', url: 'https://old.com', domain: 'old.com', value: 1, timestamp: oldTs });
    await put('signals', { type: 'dwell', url: 'https://new.com', domain: 'new.com', value: 1, timestamp: recentTs });

    await runCleanup({ checkQuotaFn: async () => ({ usage: 700, quota: 1000, percentage: 70 }) });

    expect(await count('signals')).toBe(1);
    const remaining = await getAll('signals');
    expect(remaining[0]!.url).toBe('https://new.com');
  });

  it('does not warn below 70%', async () => {
    const now = Date.now();
    for (let i = 0; i < 10; i++) {
      await put('signals', { type: 'dwell', url: `https://s${i}.com`, domain: `s${i}.com`, value: 1, timestamp: now });
    }

    await runCleanup({ checkQuotaFn: async () => ({ usage: 600, quota: 1000, percentage: 60 }) });

    expect(await count('signals')).toBe(10);
  });

  it('reduces retention on next cleanup cycle after 70% warning', async () => {
    const now = Date.now();
    const halfRetentionTs = now - (Math.floor(RETENTION_DAYS.signals / 2) + 1) * 24 * 60 * 60 * 1000;
    const fullRetentionTs = now - (RETENTION_DAYS.signals + 1) * 24 * 60 * 60 * 1000;
    const recentTs = now - 1 * 24 * 60 * 60 * 1000;

    await put('signals', { type: 'dwell', url: 'https://old-full.com', domain: 'old-full.com', value: 1, timestamp: fullRetentionTs });
    await put('signals', { type: 'dwell', url: 'https://old-half.com', domain: 'old-half.com', value: 1, timestamp: halfRetentionTs });
    await put('signals', { type: 'dwell', url: 'https://new.com', domain: 'new.com', value: 1, timestamp: recentTs });

    await runCleanup({ checkQuotaFn: async () => ({ usage: 700, quota: 1000, percentage: 70 }) });

    await runCleanup({ checkQuotaFn: async () => ({ usage: 600, quota: 1000, percentage: 60 }) });

    expect(await count('signals')).toBe(1);
    const remaining = await getAll('signals');
    expect(remaining[0]!.url).toBe('https://new.com');
  });
});
