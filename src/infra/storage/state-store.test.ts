import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach } from 'bun:test';
import { appendLlmHistoryEntry, appendPerformanceMetric } from './state-store.ts';
import { llmHistory, performanceMetrics } from './settings.ts';
import type { LlmHistoryEntry, PerformanceMetric } from '../messaging/contracts.ts';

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
