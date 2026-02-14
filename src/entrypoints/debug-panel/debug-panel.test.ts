import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import { computeStats } from './components/PerfMetrics.tsx';
import type { PerformanceMetric } from '../../infra/messaging/contracts.ts';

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
});
