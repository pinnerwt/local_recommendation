import '../test-utils/setup.ts';
import { describe, it, expect, mock } from 'bun:test';
import { withRetry, defaultShouldRetry } from './retry.ts';

describe('withRetry', () => {
  it('succeeds on first attempt', async () => {
    const fn = mock(async () => 42);
    const result = await withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 });
    expect(result).toBe(42);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries on transient error then succeeds', async () => {
    let calls = 0;
    const fn = mock(async () => {
      calls++;
      if (calls === 1) throw new TypeError('fetch failed');
      return 'ok';
    });

    const result = await withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 });
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('exhausts all attempts and throws', async () => {
    const fn = mock(async () => {
      throw new TypeError('fetch failed');
    });

    await expect(withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 })).rejects.toThrow('fetch failed');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry on non-retryable error', async () => {
    const fn = mock(async () => {
      throw new Error('400 Bad Request');
    });

    await expect(withRetry(fn, { maxAttempts: 3, baseDelayMs: 1 })).rejects.toThrow('400 Bad Request');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('custom shouldRetry override works', async () => {
    const fn = mock(async () => {
      throw new Error('custom error');
    });

    await expect(
      withRetry(fn, {
        maxAttempts: 3,
        baseDelayMs: 1,
        shouldRetry: () => false,
      }),
    ).rejects.toThrow('custom error');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('defaultShouldRetry', () => {
  it('returns true for TypeError with fetch', () => {
    expect(defaultShouldRetry(new TypeError('fetch failed'))).toBe(true);
  });

  it('returns true for 429 error', () => {
    expect(defaultShouldRetry(new Error('429 Too Many Requests'))).toBe(true);
  });

  it('returns true for 500 error', () => {
    expect(defaultShouldRetry(new Error('500 Internal Server Error'))).toBe(true);
  });

  it('returns false for 400 error', () => {
    expect(defaultShouldRetry(new Error('400 Bad Request'))).toBe(false);
  });

  it('returns true for object with 429 status', () => {
    expect(defaultShouldRetry({ status: 429 })).toBe(true);
  });

  it('returns true for object with 500 status', () => {
    expect(defaultShouldRetry({ status: 500 })).toBe(true);
  });

  it('returns false for object with 400 status', () => {
    expect(defaultShouldRetry({ status: 400 })).toBe(false);
  });
});
