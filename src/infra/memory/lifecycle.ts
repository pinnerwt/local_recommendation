import { openDatabase, del, count as dbCount } from './db.ts';
import { query } from './query.ts';
import type { StoreName } from './stores.ts';
import { STORE_NAMES } from './stores.ts';
import { createLogger } from '../logging/logger.ts';
import { lastCleanupAt } from '../storage/settings.ts';

const log = createLogger('memory:cleanup');
const quotaLog = createLogger('memory:quota');
let reducedRetention = false;

const RETENTION_DAYS_BASE = {
  signals: 90,
  pageSummaries: 30,
  feedback: 60,
  temporalPatterns: 30,
  history: 180,
} as const;

function getRetentionDays(key: keyof typeof RETENTION_DAYS_BASE): number {
  const baseValue = RETENTION_DAYS_BASE[key];
  return reducedRetention ? Math.floor(baseValue / 2) : baseValue;
}

export const RETENTION_DAYS: { readonly [K in keyof typeof RETENTION_DAYS_BASE]: number } = new Proxy(RETENTION_DAYS_BASE, {
  get(target, prop: string | symbol) {
    if (typeof prop === 'string' && prop in target) {
      return getRetentionDays(prop as keyof typeof RETENTION_DAYS_BASE);
    }
    return undefined;
  },
});

const EMBEDDINGS_KEEP = 5;
const BATCH_SIZE = 500;

export interface CleanupOptions {
  checkQuotaFn?: () => Promise<QuotaInfo>;
}

export async function runCleanup(opts?: CleanupOptions): Promise<void> {
  const start = Date.now();

  await cleanupSignals(start);
  await cleanupPageSummaries(start);
  await cleanupFeedback(start);
  await cleanupTemporalPatterns(start);
  await cleanupHistory(start);
  await trimEmbeddings();

  const quotaFn = opts?.checkQuotaFn ?? checkQuota;
  const quota = await quotaFn();

  quotaLog.info('quota check', { usage: quota.usage, quota: quota.quota, percentage: quota.percentage });

  if (quota.percentage >= 70 && quota.percentage < 90) {
    quotaLog.warn('quota warning at 70%, reducing retention for next cycle', { percentage: quota.percentage });
    reducedRetention = true;
  } else if (quota.percentage < 70) {
    reducedRetention = false;
  }

  if (quota.percentage > 90) {
    quotaLog.error('quota critical at 90%, triggering emergency cleanup', { percentage: quota.percentage });
    await emergencyCleanup();
  }

  try { await lastCleanupAt.setValue(Date.now()); } catch {}
  log.info('cleanup completed', { durationMs: Date.now() - start });
}

async function cleanupSignals(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.signals! * 24 * 60 * 60 * 1000;
  let deleted = BATCH_SIZE;
  let totalDeleted = 0;
  while (deleted === BATCH_SIZE) {
    const expired = await query('signals').byIndex('by-timestamp').below(cutoff, true).limit(BATCH_SIZE).execute();
    deleted = expired.length;
    totalDeleted += deleted;
    for (const record of expired) {
      if (record.id !== undefined) await del('signals', record.id);
    }
  }
  if (totalDeleted > 0) {
    log.info('cleaned signals', { deleted: totalDeleted });
  }
}

async function cleanupPageSummaries(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.pageSummaries! * 24 * 60 * 60 * 1000;
  let deleted = BATCH_SIZE;
  let totalDeleted = 0;
  while (deleted === BATCH_SIZE) {
    const expired = await query('pageSummaries').byIndex('by-extractedAt').below(cutoff, true).limit(BATCH_SIZE).execute();
    deleted = expired.length;
    totalDeleted += deleted;
    for (const record of expired) {
      await del('pageSummaries', record.url);
    }
  }
  if (totalDeleted > 0) {
    log.info('cleaned pageSummaries', { deleted: totalDeleted });
  }
}

async function cleanupFeedback(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.feedback! * 24 * 60 * 60 * 1000;
  let deleted = BATCH_SIZE;
  let totalDeleted = 0;
  while (deleted === BATCH_SIZE) {
    const expired = await query('feedback').byIndex('by-timestamp').below(cutoff, true).limit(BATCH_SIZE).execute();
    deleted = expired.length;
    totalDeleted += deleted;
    for (const record of expired) {
      if (record.id !== undefined) await del('feedback', record.id);
    }
  }
  if (totalDeleted > 0) {
    log.info('cleaned feedback', { deleted: totalDeleted });
  }
}

async function cleanupTemporalPatterns(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.temporalPatterns! * 24 * 60 * 60 * 1000;
  let deleted = BATCH_SIZE;
  let totalDeleted = 0;
  while (deleted === BATCH_SIZE) {
    const expired = await query('temporalPatterns').byIndex('by-detectedAt').below(cutoff, true).limit(BATCH_SIZE).execute();
    deleted = expired.length;
    totalDeleted += deleted;
    for (const record of expired) {
      if (record.id !== undefined) await del('temporalPatterns', record.id);
    }
  }
  if (totalDeleted > 0) {
    log.info('cleaned temporalPatterns', { deleted: totalDeleted });
  }
}

async function cleanupHistory(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.history! * 24 * 60 * 60 * 1000;
  let deleted = BATCH_SIZE;
  let totalDeleted = 0;
  while (deleted === BATCH_SIZE) {
    const expired = await query('history').byIndex('by-lastVisit').below(cutoff, true).limit(BATCH_SIZE).execute();
    deleted = expired.length;
    totalDeleted += deleted;
    for (const record of expired) {
      await del('history', record.url);
    }
  }
  if (totalDeleted > 0) {
    log.info('cleaned history', { deleted: totalDeleted });
  }
}

async function trimEmbeddings(): Promise<void> {
  const db = await openDatabase();
  const total = await db.count('embeddings');

  if (total <= EMBEDDINGS_KEEP) return;

  const toDelete = total - EMBEDDINGS_KEEP;
  const oldest = await query('embeddings')
    .byIndex('by-createdAt')
    .limit(toDelete)
    .execute();

  for (const record of oldest) {
    if (record.version !== undefined) {
      await del('embeddings', record.version);
    }
  }
}

async function emergencyCleanup(): Promise<void> {
  let largestStore: StoreName = 'signals';
  let largestCount = 0;

  for (const storeName of STORE_NAMES) {
    const storeCount = await dbCount(storeName);
    if (storeCount > largestCount) {
      largestCount = storeCount;
      largestStore = storeName;
    }
  }

  if (largestCount === 0) return;

  const toDelete = Math.ceil(largestCount * 0.25);
  await deleteOldestFromStore(largestStore, toDelete);
}

const INDEX_MAP: Record<StoreName, string> = {
  signals: 'by-timestamp',
  history: 'by-lastVisit',
  pageSummaries: 'by-extractedAt',
  temporalPatterns: 'by-detectedAt',
  feedback: 'by-timestamp',
  embeddings: 'by-createdAt',
  trendingContent: 'by-addedAt',
  topicPreferences: 'by-updatedAt',
  vectorEntries: 'by-lastSeen',
  emotionPreferences: 'by-timestamp',
};

const KEY_EXTRACTORS: Record<StoreName, (r: unknown) => IDBValidKey> = {
  signals: (r) => (r as { id: number }).id,
  history: (r) => (r as { url: string }).url,
  pageSummaries: (r) => (r as { url: string }).url,
  temporalPatterns: (r) => (r as { id: number }).id,
  feedback: (r) => (r as { id: number }).id,
  embeddings: (r) => (r as { version: number }).version,
  trendingContent: (r) => (r as { url: string }).url,
  topicPreferences: (r) => (r as { topic: string }).topic,
  vectorEntries: (r) => (r as { id: string }).id,
  emotionPreferences: (r) => (r as { id: string }).id,
};

async function deleteOldestFromStore(storeName: StoreName, limit: number): Promise<void> {
  switch (storeName) {
    case 'signals':
      await deleteOldestSignals(limit);
      break;
    case 'history':
      await deleteOldestHistory(limit);
      break;
    case 'pageSummaries':
      await deleteOldestPageSummaries(limit);
      break;
    case 'temporalPatterns':
      await deleteOldestTemporalPatterns(limit);
      break;
    case 'feedback':
      await deleteOldestFeedback(limit);
      break;
    case 'embeddings':
      await deleteOldestEmbeddings(limit);
      break;
  }
}

async function deleteOldestSignals(limit: number): Promise<void> {
  let remaining = limit;
  while (remaining > 0) {
    const batch = await query('signals').byIndex('by-timestamp').limit(Math.min(remaining, BATCH_SIZE)).execute();
    if (batch.length === 0) break;
    for (const r of batch) { if (r.id !== undefined) await del('signals', r.id); }
    remaining -= batch.length;
  }
}

async function deleteOldestHistory(limit: number): Promise<void> {
  let remaining = limit;
  while (remaining > 0) {
    const batch = await query('history').byIndex('by-lastVisit').limit(Math.min(remaining, BATCH_SIZE)).execute();
    if (batch.length === 0) break;
    for (const r of batch) { await del('history', r.url); }
    remaining -= batch.length;
  }
}

async function deleteOldestPageSummaries(limit: number): Promise<void> {
  let remaining = limit;
  while (remaining > 0) {
    const batch = await query('pageSummaries').byIndex('by-extractedAt').limit(Math.min(remaining, BATCH_SIZE)).execute();
    if (batch.length === 0) break;
    for (const r of batch) { await del('pageSummaries', r.url); }
    remaining -= batch.length;
  }
}

async function deleteOldestTemporalPatterns(limit: number): Promise<void> {
  let remaining = limit;
  while (remaining > 0) {
    const batch = await query('temporalPatterns').byIndex('by-detectedAt').limit(Math.min(remaining, BATCH_SIZE)).execute();
    if (batch.length === 0) break;
    for (const r of batch) { if (r.id !== undefined) await del('temporalPatterns', r.id); }
    remaining -= batch.length;
  }
}

async function deleteOldestFeedback(limit: number): Promise<void> {
  let remaining = limit;
  while (remaining > 0) {
    const batch = await query('feedback').byIndex('by-timestamp').limit(Math.min(remaining, BATCH_SIZE)).execute();
    if (batch.length === 0) break;
    for (const r of batch) { if (r.id !== undefined) await del('feedback', r.id); }
    remaining -= batch.length;
  }
}

async function deleteOldestEmbeddings(limit: number): Promise<void> {
  let remaining = limit;
  while (remaining > 0) {
    const batch = await query('embeddings').byIndex('by-createdAt').limit(Math.min(remaining, BATCH_SIZE)).execute();
    if (batch.length === 0) break;
    for (const r of batch) { if (r.version !== undefined) await del('embeddings', r.version); }
    remaining -= batch.length;
  }
}

export interface QuotaInfo {
  usage: number;
  quota: number;
  percentage: number;
}

export async function checkQuota(): Promise<QuotaInfo> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    const estimate = await navigator.storage.estimate();
    const usage = estimate.usage ?? 0;
    const quota = estimate.quota ?? 1;
    return {
      usage,
      quota,
      percentage: (usage / quota) * 100,
    };
  }

  return { usage: 0, quota: 0, percentage: 0 };
}
