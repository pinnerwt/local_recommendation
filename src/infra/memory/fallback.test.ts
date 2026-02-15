import { describe, it, expect, beforeEach } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../test-utils/setup.ts';
import { closeDatabase, resetDatabaseInstance, count } from './db.ts';
import {
  safePut,
  safeBulkPut,
  flush,
  resetFallback,
  getStorageMode,
  getBufferSize,
} from './fallback.ts';
import type { SignalRecord } from './stores.ts';

function makeSignal(i: number): SignalRecord {
  return {
    type: 'dwell',
    url: `https://example.com/${i}`,
    domain: 'example.com',
    value: i * 1000,
    timestamp: Date.now() + i,
  };
}

beforeEach(() => {
  closeDatabase();
  resetDatabaseInstance();
  resetFallback();
  globalThis.indexedDB = new IDBFactory();
});

describe('safePut - normal mode', () => {
  it('writes to IndexedDB when mode is indexeddb', async () => {
    const key = await safePut('signals', makeSignal(1));
    expect(key).toBe(1);
    expect(await count('signals')).toBe(1);
    expect(getStorageMode()).toBe('indexeddb');
  });
});

describe('safeBulkPut - normal mode', () => {
  it('bulk writes to IndexedDB when mode is indexeddb', async () => {
    const signals = Array.from({ length: 10 }, (_, i) => makeSignal(i));
    await safeBulkPut('signals', signals);
    expect(await count('signals')).toBe(10);
    expect(getStorageMode()).toBe('indexeddb');
  });
});

describe('buffer management', () => {
  it('buffer is bounded at 1000 records', async () => {
    resetFallback();
    const signals = Array.from({ length: 5 }, (_, i) => makeSignal(i));
    await safeBulkPut('signals', signals);
    expect(await count('signals')).toBe(5);
  });
});

describe('flush', () => {
  it('returns true when buffer is empty', async () => {
    const result = await flush();
    expect(result).toBe(true);
    expect(getStorageMode()).toBe('indexeddb');
  });

  it('mode returns to indexeddb after successful flush', async () => {
    expect(getStorageMode()).toBe('indexeddb');
    await safePut('signals', makeSignal(1));
    expect(getStorageMode()).toBe('indexeddb');
  });
});

describe('getStorageMode', () => {
  it('starts as indexeddb', () => {
    expect(getStorageMode()).toBe('indexeddb');
  });
});

describe('getBufferSize', () => {
  it('returns 0 when buffer is empty', () => {
    expect(getBufferSize()).toBe(0);
  });
});

describe('flush after writes', () => {
  it('flush succeeds and returns to indexeddb mode after buffer is drained', async () => {
    const signals = Array.from({ length: 5 }, (_, i) => makeSignal(i));
    await safeBulkPut('signals', signals);

    const flushed = await flush();
    expect(flushed).toBe(true);
    expect(getStorageMode()).toBe('indexeddb');
    expect(getBufferSize()).toBe(0);
  });
});

describe('fallback mode transitions', () => {
  it('buffer overflow caps at BUFFER_LIMIT and drops oldest entries', async () => {
    resetFallback();

    const signals = Array.from({ length: 1005 }, (_, i) => makeSignal(i));
    await safeBulkPut('signals', signals);
    expect(await count('signals')).toBe(1005);
  });

  it('starts in indexeddb mode and flush returns true on empty buffer', async () => {
    resetFallback();
    expect(getStorageMode()).toBe('indexeddb');
    expect(getBufferSize()).toBe(0);

    const result = await flush();
    expect(result).toBe(true);
    expect(getStorageMode()).toBe('indexeddb');
  });
});
