import { put as dbPut, bulkPut as dbBulkPut } from './db.ts';
import type { MemoryDBSchema, StoreName } from './stores.ts';
import { createLogger } from '../logging/logger.ts';

const log = createLogger('memory:fallback');

export type StorageMode = 'indexeddb' | 'memory-buffer' | 'chrome-storage';

const BUFFER_LIMIT = 1000;

interface BufferedRecord {
  storeName: StoreName;
  record: MemoryDBSchema[StoreName]['value'];
}

let storageMode: StorageMode = 'indexeddb';
const buffer: BufferedRecord[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function getStorageMode(): StorageMode {
  return storageMode;
}

export function getBufferSize(): number {
  return buffer.length;
}

export async function safePut<S extends StoreName>(
  storeName: S,
  record: MemoryDBSchema[S]['value'],
): Promise<MemoryDBSchema[S]['key'] | null> {
  if (storageMode === 'indexeddb') {
    try {
      return await dbPut(storeName, record);
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        enterFallbackMode();
        addToBuffer(storeName, record);
        return null;
      }
      throw err;
    }
  }

  addToBuffer(storeName, record);
  return null;
}

export async function safeBulkPut<S extends StoreName>(
  storeName: S,
  records: MemoryDBSchema[S]['value'][],
): Promise<void> {
  if (storageMode === 'indexeddb') {
    try {
      await dbBulkPut(storeName, records);
      return;
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        enterFallbackMode();
        for (const record of records) {
          addToBuffer(storeName, record);
        }
        return;
      }
      throw err;
    }
  }

  for (const record of records) {
    addToBuffer(storeName, record);
  }
}

export async function flush(): Promise<boolean> {
  if (buffer.length === 0) {
    storageMode = 'indexeddb';
    return true;
  }

  const grouped = new Map<StoreName, MemoryDBSchema[StoreName]['value'][]>();
  for (const entry of buffer) {
    const list = grouped.get(entry.storeName) ?? [];
    list.push(entry.record);
    grouped.set(entry.storeName, list);
  }

  try {
    for (const [storeName, records] of grouped) {
      await dbBulkPut(storeName, records);
    }
    buffer.length = 0;
    storageMode = 'indexeddb';
    return true;
  } catch {
    return false;
  }
}

export function resetFallback(): void {
  buffer.length = 0;
  storageMode = 'indexeddb';
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

function addToBuffer(storeName: StoreName, record: MemoryDBSchema[StoreName]['value']): void {
  buffer.push({ storeName, record });
  if (buffer.length > BUFFER_LIMIT) {
    log.warn('buffer overflow, dropping oldest records', { dropped: buffer.length - BUFFER_LIMIT });
    buffer.splice(0, buffer.length - BUFFER_LIMIT);
  }
}

export function enterFallbackMode(): void {
  log.warn('entering fallback mode', { mode: 'memory-buffer' });
  storageMode = 'memory-buffer';
  void triggerImmediateCleanup();
  scheduleFlush();
}

async function triggerImmediateCleanup(): Promise<void> {
  try {
    const { runCleanup } = await import('./lifecycle.ts');
    await runCleanup();
  } catch (err) {
    log.error('immediate cleanup failed', err);
  }
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    const success = await flush();
    if (!success && buffer.length > 0) {
      scheduleFlush();
    }
  }, 5 * 60 * 1000);
}

export function isQuotaError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'QuotaExceededError') {
    return true;
  }
  if (err instanceof Error && err.message.includes('quota')) {
    return true;
  }
  return false;
}
