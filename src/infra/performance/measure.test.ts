import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach } from 'bun:test';
import { measureAsync, _getBuffer, _clearBuffer, _flushBuffer } from './measure.ts';
import { performanceMetrics } from '../storage/settings.ts';

describe('measureAsync', () => {
  beforeEach(async () => {
    _clearBuffer();
    await performanceMetrics.setValue([]);
  });

  it('records timing for successful async function', async () => {
    await measureAsync('test:op', async () => 'done');

    const buffer = _getBuffer();
    expect(buffer).toHaveLength(1);
    expect(buffer[0]!.operation).toBe('test:op');
    expect(buffer[0]!.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('returns the result of the wrapped function', async () => {
    const result = await measureAsync('test:op', async () => 42);
    expect(result).toBe(42);
  });

  it('records timing even when function throws', async () => {
    try {
      await measureAsync('test:fail', async () => {
        throw new Error('boom');
      });
    } catch {}

    const buffer = _getBuffer();
    expect(buffer).toHaveLength(1);
    expect(buffer[0]!.operation).toBe('test:fail');
  });

  it('re-throws the original error', async () => {
    await expect(
      measureAsync('test:fail', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });

  it('passes metadata through to entry', async () => {
    await measureAsync('test:meta', async () => 'ok', { foo: 'bar' });

    const buffer = _getBuffer();
    expect(buffer[0]!.metadata).toEqual({ foo: 'bar' });
  });

  it('flushBuffer writes to storage', async () => {
    await measureAsync('test:flush', async () => 'ok');
    await _flushBuffer();

    const stored = await performanceMetrics.getValue();
    expect(stored).toHaveLength(1);
    expect(stored[0]!.operation).toBe('test:flush');
  });

  it('buffer is cleared after flush', async () => {
    await measureAsync('test:clear', async () => 'ok');
    await _flushBuffer();

    expect(_getBuffer()).toHaveLength(0);
  });
});
