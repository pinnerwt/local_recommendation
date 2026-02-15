import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import {
  appendLlmHistoryEntry,
  appendPerformanceMetric,
  appendUserSignal,
  getUserSignals,
  getRecentHistory,
  setRecentHistory,
  getUserEmbedding,
  setUserEmbedding,
  getFeedbackScores,
  setFeedbackScores,
  querySignalsByTimeRange,
  querySignalsByDomain,
  queryHistoryByDomain,
  queryRecentHistory,
  getLatestEmbedding,
  queryFeedbackByTimeRange,
  setTemporalPatterns,
  getTemporalPatterns,
  getTrendingContent,
} from './state-store.ts';
import { llmHistory, performanceMetrics } from './settings.ts';
import { closeDatabase, resetDatabaseInstance, forceDisableDatabase } from '../memory/db.ts';
import { resetFallback } from '../memory/fallback.ts';
import {
  userSignals as chromeUserSignals,
  recommendationHistory as chromeRecommendationHistory,
  userEmbedding as chromeUserEmbedding,
  trendingContent as chromeTrendingContent,
  feedbackScores as chromeFeedbackScores,
} from './settings.ts';
import type { LlmHistoryEntry, PerformanceMetric, UserSignal } from '../messaging/contracts.ts';
import type { HistoryEntry } from '../recommendation/candidate-gen.ts';

function makeLlmEntry(overrides?: Partial<LlmHistoryEntry>): LlmHistoryEntry {
  return {
    featureId: 'web-summaries',
    model: 'gpt-4o',
    messages: [{ role: 'user', content: 'test' }],
    response: 'response',
    inputTokens: 10,
    outputTokens: 5,
    durationMs: 100,
    timestamp: Date.now(),
    retryCount: 0,
    ...overrides,
  };
}

function makePerfMetric(overrides?: Partial<PerformanceMetric>): PerformanceMetric {
  return {
    operation: 'test:op',
    durationMs: 50,
    timestamp: Date.now(),
    ...overrides,
  };
}

function makeSignal(overrides?: Partial<UserSignal>): UserSignal {
  return {
    type: 'dwell',
    url: 'https://example.com',
    domain: 'example.com',
    value: 5000,
    timestamp: Date.now(),
    ...overrides,
  };
}

function makeHistoryEntry(overrides?: Partial<HistoryEntry>): HistoryEntry {
  return {
    url: 'https://example.com',
    title: 'Example',
    domain: 'example.com',
    topics: ['tech'],
    dwellMs: 5000,
    scrollDepth: 80,
    visitCount: 1,
    lastVisit: Date.now(),
    ...overrides,
  };
}

describe('appendUserSignal (IndexedDB)', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('writes signal to IndexedDB', async () => {
    const signal = makeSignal({ timestamp: 1000 });
    await appendUserSignal(signal);

    const signals = await getUserSignals();
    expect(signals).toHaveLength(1);
    expect(signals[0]!.url).toBe('https://example.com');
    expect(signals[0]!.timestamp).toBe(1000);
  });

  it('appends multiple signals', async () => {
    await appendUserSignal(makeSignal({ url: 'https://a.com', timestamp: 1000 }));
    await appendUserSignal(makeSignal({ url: 'https://b.com', timestamp: 2000 }));

    const signals = await getUserSignals();
    expect(signals).toHaveLength(2);
  });
});

describe('querySignalsByTimeRange', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('returns signals within time range', async () => {
    await appendUserSignal(makeSignal({ timestamp: 1000 }));
    await appendUserSignal(makeSignal({ timestamp: 2000 }));
    await appendUserSignal(makeSignal({ timestamp: 3000 }));

    const result = await querySignalsByTimeRange(1500, 2500);
    expect(result).toHaveLength(1);
    expect(result[0]!.timestamp).toBe(2000);
  });

  it('returns empty array when no signals in range', async () => {
    await appendUserSignal(makeSignal({ timestamp: 1000 }));
    const result = await querySignalsByTimeRange(2000, 3000);
    expect(result).toHaveLength(0);
  });
});

describe('querySignalsByDomain', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('returns signals for a specific domain', async () => {
    await appendUserSignal(makeSignal({ domain: 'a.com', url: 'https://a.com', timestamp: 1000 }));
    await appendUserSignal(makeSignal({ domain: 'b.com', url: 'https://b.com', timestamp: 2000 }));
    await appendUserSignal(makeSignal({ domain: 'a.com', url: 'https://a.com/page', timestamp: 3000 }));

    const result = await querySignalsByDomain('a.com');
    expect(result).toHaveLength(2);
    expect(result.every((s) => s.domain === 'a.com')).toBe(true);
  });

  it('filters by domain and time range', async () => {
    await appendUserSignal(makeSignal({ domain: 'a.com', url: 'https://a.com', timestamp: 1000 }));
    await appendUserSignal(makeSignal({ domain: 'a.com', url: 'https://a.com/2', timestamp: 3000 }));

    const result = await querySignalsByDomain('a.com', 500, 1500);
    expect(result).toHaveLength(1);
    expect(result[0]!.timestamp).toBe(1000);
  });
});

describe('setRecentHistory / getRecentHistory (IndexedDB)', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('writes and reads history from IndexedDB', async () => {
    const entries = [
      makeHistoryEntry({ url: 'https://a.com' }),
      makeHistoryEntry({ url: 'https://b.com' }),
    ];
    await setRecentHistory(entries);

    const result = await getRecentHistory();
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.url).sort()).toEqual(['https://a.com', 'https://b.com']);
  });

  it('replaces existing history on set', async () => {
    await setRecentHistory([makeHistoryEntry({ url: 'https://old.com' })]);
    await setRecentHistory([makeHistoryEntry({ url: 'https://new.com' })]);

    const result = await getRecentHistory();
    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://new.com');
  });
});

describe('queryHistoryByDomain', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('returns history entries for a specific domain', async () => {
    await setRecentHistory([
      makeHistoryEntry({ url: 'https://a.com', domain: 'a.com' }),
      makeHistoryEntry({ url: 'https://b.com', domain: 'b.com' }),
      makeHistoryEntry({ url: 'https://a.com/page2', domain: 'a.com' }),
    ]);

    const result = await queryHistoryByDomain('a.com');
    expect(result).toHaveLength(2);
    expect(result.every((h) => h.domain === 'a.com')).toBe(true);
  });
});

describe('queryRecentHistory', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('returns history entries from last N days', async () => {
    const now = Date.now();
    const threeDaysAgo = now - 3 * 24 * 60 * 60 * 1000;
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;

    await setRecentHistory([
      makeHistoryEntry({ url: 'https://recent.com', lastVisit: threeDaysAgo }),
      makeHistoryEntry({ url: 'https://old.com', lastVisit: tenDaysAgo }),
    ]);

    const result = await queryRecentHistory(7);
    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://recent.com');
  });
});

describe('setUserEmbedding / getUserEmbedding (IndexedDB)', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('writes and reads embedding via IndexedDB', async () => {
    await setUserEmbedding({ javascript: 0.8, react: 0.6 });

    const result = await getUserEmbedding();
    expect(result).toBeDefined();
    expect(result!.javascript).toBe(0.8);
    expect(result!.react).toBe(0.6);
  });

  it('overwrites previous embedding', async () => {
    await setUserEmbedding({ javascript: 0.8 });
    await setUserEmbedding({ python: 0.9 });

    const result = await getUserEmbedding();
    expect(result).toBeDefined();
    expect(result!.python).toBe(0.9);
  });
});

describe('getLatestEmbedding', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('returns the latest embedding record', async () => {
    await setUserEmbedding({ javascript: 0.8 });
    await setUserEmbedding({ python: 0.9 });

    const latest = await getLatestEmbedding();
    expect(latest).toBeDefined();
    expect(latest!.vector.python).toBe(0.9);
  });

  it('returns undefined when no embeddings exist', async () => {
    const result = await getLatestEmbedding();
    expect(result).toBeUndefined();
  });
});

describe('setFeedbackScores / getFeedbackScores (IndexedDB)', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('writes and reads feedback scores', async () => {
    await setFeedbackScores({ tech: 0.5, news: -0.3 });

    const result = await getFeedbackScores();
    expect(result.tech).toBe(1);
    expect(result.news).toBe(-1);
  });

  it('replaces existing scores', async () => {
    await setFeedbackScores({ tech: 0.5 });
    await setFeedbackScores({ sports: 0.7 });

    const result = await getFeedbackScores();
    expect(result.sports).toBe(1);
    expect(result.tech).toBeUndefined();
  });
});

describe('queryFeedbackByTimeRange', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('returns feedback records within time range', async () => {
    await setFeedbackScores({ tech: 0.5 });

    const result = await queryFeedbackByTimeRange(0, Date.now() + 1000);
    expect(result.length).toBeGreaterThan(0);
  });
});

describe('appendLlmHistoryEntry', () => {
  beforeEach(async () => {
    await llmHistory.setValue([]);
  });

  it('appends entry to empty list', async () => {
    await appendLlmHistoryEntry(makeLlmEntry());
    const entries = await llmHistory.getValue();
    expect(entries).toHaveLength(1);
  });

  it('caps at 100 entries', async () => {
    const existing = Array.from({ length: 100 }, (_, i) =>
      makeLlmEntry({ timestamp: i }),
    );
    await llmHistory.setValue(existing);

    await appendLlmHistoryEntry(makeLlmEntry({ timestamp: 999 }));

    const entries = await llmHistory.getValue();
    expect(entries).toHaveLength(100);
    expect(entries[0]!.timestamp).toBe(1);
    expect(entries[99]!.timestamp).toBe(999);
  });
});

describe('appendPerformanceMetric', () => {
  beforeEach(async () => {
    await performanceMetrics.setValue([]);
  });

  it('appends metric to empty list', async () => {
    await appendPerformanceMetric(makePerfMetric());
    const metrics = await performanceMetrics.getValue();
    expect(metrics).toHaveLength(1);
  });

  it('caps at 200 entries', async () => {
    const existing = Array.from({ length: 200 }, (_, i) =>
      makePerfMetric({ timestamp: i }),
    );
    await performanceMetrics.setValue(existing);

    await appendPerformanceMetric(makePerfMetric({ timestamp: 999 }));

    const metrics = await performanceMetrics.getValue();
    expect(metrics).toHaveLength(200);
    expect(metrics[0]!.timestamp).toBe(1);
    expect(metrics[199]!.timestamp).toBe(999);
  });
});

describe('setTemporalPatterns / getTemporalPatterns', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('stores and retrieves temporal patterns', async () => {
    const now = Date.now();
    const patterns = [
      { timeSlot: 'morning', days: ['Mon', 'Wed'], topics: ['tech'], confidence: 0.85, detectedAt: now },
      { timeSlot: 'evening', days: ['Fri'], topics: ['news'], confidence: 0.72, detectedAt: now },
    ];

    await setTemporalPatterns(patterns);

    const result = await getTemporalPatterns();
    expect(result).toHaveLength(2);
    expect(result.map((p) => p.timeSlot).sort()).toEqual(['evening', 'morning']);
  });

  it('replaces existing patterns on set', async () => {
    const now = Date.now();
    await setTemporalPatterns([
      { timeSlot: 'morning', days: ['Mon'], topics: ['tech'], confidence: 0.9, detectedAt: now },
    ]);
    await setTemporalPatterns([
      { timeSlot: 'afternoon', days: ['Tue'], topics: ['sports'], confidence: 0.6, detectedAt: now },
    ]);

    const result = await getTemporalPatterns();
    expect(result).toHaveLength(1);
    expect(result[0]!.timeSlot).toBe('afternoon');
  });

  it('returns empty array when no patterns exist', async () => {
    const result = await getTemporalPatterns();
    expect(result).toHaveLength(0);
  });
});

describe('DB fallback to chrome.storage', () => {
  beforeEach(async () => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    forceDisableDatabase();
  });

  it('getUserSignals falls back to chrome.storage', async () => {
    const signals = [makeSignal({ url: 'https://fallback.com', timestamp: 1000 })];
    await chromeUserSignals.setValue(signals);

    const result = await getUserSignals();
    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://fallback.com');
  });

  it('getRecentHistory falls back to chrome.storage', async () => {
    const entries = [makeHistoryEntry({ url: 'https://fallback-history.com' })];
    await chromeRecommendationHistory.setValue(entries);

    const result = await getRecentHistory();
    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://fallback-history.com');
  });

  it('getUserEmbedding falls back to chrome.storage', async () => {
    await chromeUserEmbedding.setValue({ tech: 0.9 });

    const result = await getUserEmbedding();
    expect(result).toBeDefined();
    expect(result!.tech).toBe(0.9);
  });

  it('getLatestEmbedding returns undefined on fallback', async () => {
    const result = await getLatestEmbedding();
    expect(result).toBeUndefined();
  });

  it('getTrendingContent falls back to chrome.storage', async () => {
    await chromeTrendingContent.setValue([
      { url: 'https://trending.com', title: 'Trending', domain: 'trending.com', topics: ['tech'] },
    ]);

    const result = await getTrendingContent();
    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://trending.com');
  });

  it('getFeedbackScores falls back to chrome.storage', async () => {
    await chromeFeedbackScores.setValue({ tech: 0.5, news: -0.3 });

    const result = await getFeedbackScores();
    expect(result.tech).toBe(0.5);
    expect(result.news).toBe(-0.3);
  });
});

describe('topicPreferences CRUD (IndexedDB)', () => {
  beforeEach(() => {
    closeDatabase();
    resetDatabaseInstance();
    resetFallback();
    globalThis.indexedDB = new IDBFactory();
  });

  it('writes and reads topic preference', async () => {
    const { putTopicPreference, getTopicPreference } = await import('./state-store.ts');
    const record = {
      topic: 'javascript',
      weight: 0.8,
      embedding: [0.1, 0.2, 0.3],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: Date.now(),
    };

    await putTopicPreference(record);
    const result = await getTopicPreference('javascript');

    expect(result).toBeDefined();
    expect(result!.topic).toBe('javascript');
    expect(result!.weight).toBe(0.8);
    expect(result!.embedding).toEqual([0.1, 0.2, 0.3]);
  });

  it('getAllTopicPreferences returns all records', async () => {
    const { putTopicPreference, getAllTopicPreferences } = await import('./state-store.ts');
    const now = Date.now();

    await putTopicPreference({
      topic: 'javascript',
      weight: 0.8,
      embedding: [0.1, 0.2, 0.3],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: now,
    });
    await putTopicPreference({
      topic: 'python',
      weight: -0.5,
      embedding: [0.4, 0.5, 0.6],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: now,
    });

    const result = await getAllTopicPreferences();
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.topic).sort()).toEqual(['javascript', 'python']);
  });

  it('deleteTopicPreference removes record', async () => {
    const { putTopicPreference, getTopicPreference, deleteTopicPreference } = await import('./state-store.ts');
    const record = {
      topic: 'javascript',
      weight: 0.8,
      embedding: [0.1, 0.2, 0.3],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: Date.now(),
    };

    await putTopicPreference(record);
    await deleteTopicPreference('javascript');
    const result = await getTopicPreference('javascript');

    expect(result).toBeUndefined();
  });

  it('clearTopicPreferences removes all records', async () => {
    const { putTopicPreference, getAllTopicPreferences, clearTopicPreferences } = await import('./state-store.ts');
    const now = Date.now();

    await putTopicPreference({
      topic: 'javascript',
      weight: 0.8,
      embedding: [0.1, 0.2, 0.3],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: now,
    });
    await putTopicPreference({
      topic: 'python',
      weight: -0.5,
      embedding: [0.4, 0.5, 0.6],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: now,
    });

    await clearTopicPreferences();
    const result = await getAllTopicPreferences();

    expect(result).toHaveLength(0);
  });

  it('putTopicPreference upserts existing record', async () => {
    const { putTopicPreference, getTopicPreference } = await import('./state-store.ts');
    const now = Date.now();

    await putTopicPreference({
      topic: 'javascript',
      weight: 0.8,
      embedding: [0.1, 0.2, 0.3],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: now,
    });

    await putTopicPreference({
      topic: 'javascript',
      weight: 0.9,
      embedding: [0.2, 0.3, 0.4],
      modelId: 'all-MiniLM-L6-v2',
      updatedAt: now + 1000,
    });

    const result = await getTopicPreference('javascript');
    expect(result!.weight).toBe(0.9);
    expect(result!.embedding).toEqual([0.2, 0.3, 0.4]);
    expect(result!.updatedAt).toBe(now + 1000);
  });
});
