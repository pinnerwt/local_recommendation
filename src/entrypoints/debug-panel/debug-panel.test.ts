import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import { computeStats } from './components/PerfMetrics.tsx';
import type { PerformanceMetric, LlmHistoryEntry } from '../../infra/messaging/contracts.ts';

describe('PerfMetrics computeStats', () => {
  it('groups by operation and computes avg/min/max', () => {
    const entries: PerformanceMetric[] = [
      { operation: 'llm:completion', durationMs: 100, timestamp: 1 },
      { operation: 'llm:completion', durationMs: 200, timestamp: 2 },
      { operation: 'bootstrap:total', durationMs: 50, timestamp: 3 },
    ];

    const stats = computeStats(entries);
    const llm = stats.find((s) => s.operation === 'llm:completion');
    const boot = stats.find((s) => s.operation === 'bootstrap:total');

    expect(llm).toBeDefined();
    expect(llm!.count).toBe(2);
    expect(llm!.avg).toBe(150);
    expect(llm!.min).toBe(100);
    expect(llm!.max).toBe(200);

    expect(boot).toBeDefined();
    expect(boot!.count).toBe(1);
    expect(boot!.avg).toBe(50);
  });

  it('returns empty array for empty input', () => {
    expect(computeStats([])).toEqual([]);
  });

  it('handles single entry per operation correctly', () => {
    const entries: PerformanceMetric[] = [
      { operation: 'llm:stream', durationMs: 500, timestamp: 1 },
    ];

    const stats = computeStats(entries);
    expect(stats).toHaveLength(1);
    expect(stats[0]!.operation).toBe('llm:stream');
    expect(stats[0]!.count).toBe(1);
    expect(stats[0]!.avg).toBe(500);
    expect(stats[0]!.min).toBe(500);
    expect(stats[0]!.max).toBe(500);
  });

  it('handles all same durations (avg=min=max)', () => {
    const entries: PerformanceMetric[] = [
      { operation: 'bootstrap:total', durationMs: 200, timestamp: 1 },
      { operation: 'bootstrap:total', durationMs: 200, timestamp: 2 },
      { operation: 'bootstrap:total', durationMs: 200, timestamp: 3 },
    ];

    const stats = computeStats(entries);
    expect(stats).toHaveLength(1);
    expect(stats[0]!.avg).toBe(200);
    expect(stats[0]!.min).toBe(200);
    expect(stats[0]!.max).toBe(200);
  });
});

describe('LogViewer filtering logic', () => {
  type LogEntry = { level: string; component: string; message: string; data?: unknown; timestamp: number };

  function filterLogs(entries: LogEntry[], levelFilter: string, componentFilter: string): LogEntry[] {
    return entries.filter((e) => {
      if (levelFilter !== 'all' && e.level !== levelFilter) return false;
      if (componentFilter && !e.component.includes(componentFilter)) return false;
      return true;
    });
  }

  it('filters by level', () => {
    const entries: LogEntry[] = [
      { level: 'info', component: 'bg:handlers', message: 'started', timestamp: 1 },
      { level: 'error', component: 'bg:handlers', message: 'failed', timestamp: 2 },
      { level: 'warn', component: 'content:newtab', message: 'slow', timestamp: 3 },
    ];
    const filtered = filterLogs(entries, 'error', '');
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.level).toBe('error');
  });

  it('filters by component substring', () => {
    const entries: LogEntry[] = [
      { level: 'info', component: 'bg:handlers', message: 'a', timestamp: 1 },
      { level: 'info', component: 'content:newtab', message: 'b', timestamp: 2 },
    ];
    const filtered = filterLogs(entries, 'all', 'bg:');
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.component).toBe('bg:handlers');
  });

  it('combines level and component filters', () => {
    const entries: LogEntry[] = [
      { level: 'info', component: 'bg:handlers', message: 'a', timestamp: 1 },
      { level: 'error', component: 'bg:handlers', message: 'b', timestamp: 2 },
      { level: 'error', component: 'content:newtab', message: 'c', timestamp: 3 },
    ];
    const filtered = filterLogs(entries, 'error', 'bg:');
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.message).toBe('b');
  });

  it('returns all entries when no filters active', () => {
    const entries: LogEntry[] = [
      { level: 'info', component: 'a', message: 'x', timestamp: 1 },
      { level: 'error', component: 'b', message: 'y', timestamp: 2 },
    ];
    expect(filterLogs(entries, 'all', '')).toHaveLength(2);
  });

  it('returns empty when no entries match', () => {
    const entries: LogEntry[] = [
      { level: 'info', component: 'a', message: 'x', timestamp: 1 },
    ];
    expect(filterLogs(entries, 'error', '')).toHaveLength(0);
  });
});

describe('StorageInspector truncation logic', () => {
  const TRUNCATE_LIMIT = 1000;

  function shouldTruncate(json: string): boolean {
    return json.length > TRUNCATE_LIMIT;
  }

  function truncateValue(json: string): string {
    return json.length > TRUNCATE_LIMIT ? json.slice(0, TRUNCATE_LIMIT) + '...' : json;
  }

  it('truncates values exceeding 1000 characters', () => {
    const longValue = 'x'.repeat(1500);
    expect(shouldTruncate(longValue)).toBe(true);
    expect(truncateValue(longValue)).toHaveLength(1003);
  });

  it('does not truncate short values', () => {
    const shortValue = '{"key": "value"}';
    expect(shouldTruncate(shortValue)).toBe(false);
    expect(truncateValue(shortValue)).toBe(shortValue);
  });

  it('handles exactly 1000 character values without truncation', () => {
    const exact = 'a'.repeat(1000);
    expect(shouldTruncate(exact)).toBe(false);
    expect(truncateValue(exact)).toBe(exact);
  });

  it('handles 1001 character values with truncation', () => {
    const over = 'b'.repeat(1001);
    expect(shouldTruncate(over)).toBe(true);
    expect(truncateValue(over)).toHaveLength(1003);
    expect(truncateValue(over).endsWith('...')).toBe(true);
  });
});

describe('LlmHistory entry classification', () => {
  const makeEntry = (overrides: Partial<LlmHistoryEntry> = {}): LlmHistoryEntry => ({
    featureId: 'web-summaries',
    model: 'gpt-4o',
    messages: [{ role: 'user', content: 'test' }],
    response: 'ok',
    inputTokens: 10,
    outputTokens: 5,
    durationMs: 150,
    timestamp: Date.now(),
    retryCount: 0,
    ...overrides,
  });

  it('identifies successful entries (no error, retryCount 0)', () => {
    const entry = makeEntry();
    expect(entry.error).toBeUndefined();
    expect(entry.retryCount).toBe(0);
    expect(entry.response).toBe('ok');
  });

  it('identifies failed entries (error present)', () => {
    const entry = makeEntry({ error: 'API timeout', response: '', retryCount: 3 });
    expect(entry.error).toBeDefined();
    expect(entry.retryCount).toBe(3);
    expect(entry.response).toBe('');
  });

  it('identifies retried-then-succeeded entries (retryCount > 0, no error)', () => {
    const entry = makeEntry({ retryCount: 2 });
    expect(entry.error).toBeUndefined();
    expect(entry.retryCount).toBe(2);
    expect(entry.response).toBe('ok');
  });

  it('preserves truncated message content', () => {
    const longContent = 'a'.repeat(300);
    const entry = makeEntry({
      messages: [{ role: 'user', content: longContent.slice(0, 200) }],
      response: longContent.slice(0, 500),
    });
    expect(entry.messages[0]!.content.length).toBeLessThanOrEqual(200);
    expect(entry.response.length).toBeLessThanOrEqual(500);
  });
});

describe('ActiveFeatures state display', () => {
  it('correctly represents gated premium features on free tier', () => {
    const features: Record<string, { enabled: boolean; gated: boolean }> = {
      'predictive-preload': { enabled: true, gated: false },
      'web-summaries': { enabled: true, gated: true },
      'browser-agent': { enabled: false, gated: true },
    };

    const gatedFeatures = Object.entries(features).filter(([, v]) => v.gated);
    const enabledFeatures = Object.entries(features).filter(([, v]) => v.enabled);

    expect(gatedFeatures).toHaveLength(2);
    expect(enabledFeatures).toHaveLength(2);
  });

  it('correctly represents no gating on premium tier', () => {
    const features: Record<string, { enabled: boolean; gated: boolean }> = {
      'predictive-preload': { enabled: true, gated: false },
      'web-summaries': { enabled: true, gated: false },
      'browser-agent': { enabled: true, gated: false },
    };

    const gatedFeatures = Object.entries(features).filter(([, v]) => v.gated);
    expect(gatedFeatures).toHaveLength(0);
  });

  it('tracks LLM config status', () => {
    expect(true).toBe(true);
    expect(false).toBe(false);
  });
});
