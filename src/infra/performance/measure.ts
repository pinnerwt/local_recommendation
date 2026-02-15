import { performanceMetrics } from '../storage/settings.ts';
import type { PerformanceMetric } from '../messaging/contracts.ts';

const PERF_BUFFER_CAP = 200;
let buffer: PerformanceMetric[] = [];
let pendingFlush: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush(): void {
  if (pendingFlush !== null) return;
  pendingFlush = setTimeout(() => {
    pendingFlush = null;
    void flushBuffer();
  }, 500);
}

async function flushBuffer(): Promise<void> {
  if (buffer.length === 0) return;
  const toFlush = buffer;
  buffer = [];

  try {
    const existing = await performanceMetrics.getValue();
    const merged = [...existing, ...toFlush];
    const trimmed = merged.length > PERF_BUFFER_CAP
      ? merged.slice(merged.length - PERF_BUFFER_CAP)
      : merged;
    await performanceMetrics.setValue(trimmed);
  } catch {}
}

function appendToBuffer(entry: PerformanceMetric): void {
  buffer.push(entry);
  scheduleFlush();
}

export async function measureAsync<T>(
  operation: string,
  fn: () => Promise<T>,
  metadata?: Record<string, unknown>,
): Promise<T> {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    const durationMs = Math.round(performance.now() - start);
    const entry: PerformanceMetric = {
      operation,
      durationMs,
      timestamp: Date.now(),
    };
    if (metadata !== undefined) {
      entry.metadata = metadata;
    }
    appendToBuffer(entry);
  }
}

export function _getBuffer(): PerformanceMetric[] {
  return buffer;
}

export function _clearBuffer(): void {
  buffer = [];
  if (pendingFlush !== null) {
    clearTimeout(pendingFlush);
    pendingFlush = null;
  }
}

export function _flushBuffer(): Promise<void> {
  return flushBuffer();
}
