import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../test-utils/setup.ts';
import { closeDatabase, resetDatabaseInstance, bulkPut, put } from './db.ts';
import { query } from './query.ts';
import type { SignalRecord, HistoryRecord } from './stores.ts';

const NOW = 1700000000000;

function makeSignal(
  overrides: Partial<SignalRecord> & { timestamp: number; domain: string },
): SignalRecord {
  return {
    type: 'dwell',
    url: `https://${overrides.domain}/page`,
    value: 5000,
    ...overrides,
  };
}

beforeEach(() => {
  closeDatabase();
  resetDatabaseInstance();
  globalThis.indexedDB = new IDBFactory();
});

describe('query builder - time range', () => {
  it('returns signals within a timestamp range', async () => {
    await bulkPut(
      'signals',
      [100, 200, 300, 400, 500].map((t) =>
        makeSignal({ timestamp: NOW + t, domain: 'a.com' }),
      ),
    );

    const results = await query('signals')
      .byIndex('by-timestamp')
      .range(NOW + 200, NOW + 400)
      .execute();

    expect(results).toHaveLength(3);
    expect(results[0]!.timestamp).toBe(NOW + 200);
    expect(results[2]!.timestamp).toBe(NOW + 400);
  });

  it('returns empty array when no records match', async () => {
    await put('signals', makeSignal({ timestamp: NOW, domain: 'a.com' }));
    const results = await query('signals')
      .byIndex('by-timestamp')
      .range(NOW + 1000, NOW + 2000)
      .execute();
    expect(results).toHaveLength(0);
  });
});

describe('query builder - domain filter', () => {
  it('returns signals for a specific domain', async () => {
    await bulkPut('signals', [
      makeSignal({ timestamp: NOW, domain: 'a.com' }),
      makeSignal({ timestamp: NOW + 1, domain: 'b.com' }),
      makeSignal({ timestamp: NOW + 2, domain: 'a.com' }),
      makeSignal({ timestamp: NOW + 3, domain: 'c.com' }),
    ]);

    const results = await query('signals')
      .byIndex('by-domain')
      .equals('a.com')
      .execute();

    expect(results).toHaveLength(2);
    results.forEach((r) => expect(r.domain).toBe('a.com'));
  });
});

describe('query builder - compound index', () => {
  it('queries by domain AND timestamp range', async () => {
    await bulkPut('signals', [
      makeSignal({ timestamp: NOW + 100, domain: 'a.com' }),
      makeSignal({ timestamp: NOW + 200, domain: 'a.com' }),
      makeSignal({ timestamp: NOW + 300, domain: 'b.com' }),
      makeSignal({ timestamp: NOW + 400, domain: 'a.com' }),
    ]);

    const results = await query('signals')
      .byIndex('by-domain-timestamp')
      .range(['a.com', NOW + 150], ['a.com', NOW + 450])
      .execute();

    expect(results).toHaveLength(2);
    expect(results[0]!.timestamp).toBe(NOW + 200);
    expect(results[1]!.timestamp).toBe(NOW + 400);
  });
});

describe('query builder - limit', () => {
  it('caps results at the specified limit', async () => {
    await bulkPut(
      'signals',
      Array.from({ length: 20 }, (_, i) =>
        makeSignal({ timestamp: NOW + i, domain: 'a.com' }),
      ),
    );

    const results = await query('signals')
      .byIndex('by-timestamp')
      .above(NOW)
      .limit(5)
      .execute();

    expect(results).toHaveLength(5);
  });
});

describe('query builder - count', () => {
  it('returns count without loading data', async () => {
    await bulkPut(
      'signals',
      Array.from({ length: 15 }, (_, i) =>
        makeSignal({ timestamp: NOW + i, domain: 'a.com' }),
      ),
    );

    const total = await query('signals')
      .byIndex('by-timestamp')
      .range(NOW + 5, NOW + 10)
      .count();

    expect(total).toBe(6);
  });

  it('returns 0 for empty range', async () => {
    const total = await query('signals')
      .byIndex('by-timestamp')
      .range(NOW, NOW + 100)
      .count();
    expect(total).toBe(0);
  });
});

describe('query builder - desc ordering', () => {
  it('returns results in descending order', async () => {
    await bulkPut(
      'signals',
      [100, 200, 300].map((t) =>
        makeSignal({ timestamp: NOW + t, domain: 'a.com' }),
      ),
    );

    const results = await query('signals')
      .byIndex('by-timestamp')
      .above(NOW)
      .desc()
      .execute();

    expect(results[0]!.timestamp).toBe(NOW + 300);
    expect(results[2]!.timestamp).toBe(NOW + 100);
  });
});

describe('query builder - history store', () => {
  it('queries history by domain index', async () => {
    const entries: HistoryRecord[] = [
      {
        url: 'https://a.com/1',
        title: 'A1',
        domain: 'a.com',
        topics: ['tech'],
        dwellMs: 5000,
        scrollDepth: 80,
        visitCount: 1,
        lastVisit: NOW,
        updatedAt: NOW,
      },
      {
        url: 'https://b.com/1',
        title: 'B1',
        domain: 'b.com',
        topics: ['news'],
        dwellMs: 3000,
        scrollDepth: 50,
        visitCount: 1,
        lastVisit: NOW + 1,
        updatedAt: NOW + 1,
      },
    ];
    await bulkPut('history', entries);

    const results = await query('history')
      .byIndex('by-domain')
      .equals('a.com')
      .execute();

    expect(results).toHaveLength(1);
    expect(results[0]!.title).toBe('A1');
  });

  it('queries history by lastVisit range', async () => {
    const entries: HistoryRecord[] = Array.from({ length: 5 }, (_, i) => ({
      url: `https://example.com/${i}`,
      title: `Page ${i}`,
      domain: 'example.com',
      topics: [],
      dwellMs: 5000,
      scrollDepth: 80,
      visitCount: 1,
      lastVisit: NOW + i * 1000,
      updatedAt: NOW + i * 1000,
    }));
    await bulkPut('history', entries);

    const results = await query('history')
      .byIndex('by-lastVisit')
      .range(NOW + 2000, NOW + 4000)
      .execute();

    expect(results).toHaveLength(3);
  });
});
