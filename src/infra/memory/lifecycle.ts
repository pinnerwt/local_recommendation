import { openDatabase, del } from './db.ts';
import { query } from './query.ts';

export const RETENTION_DAYS: Record<string, number> = {
  signals: 90,
  pageSummaries: 30,
  feedback: 60,
  temporalPatterns: 30,
  history: 180,
};

const EMBEDDINGS_KEEP = 5;

export async function runCleanup(): Promise<void> {
  const now = Date.now();

  await cleanupSignals(now);
  await cleanupPageSummaries(now);
  await cleanupFeedback(now);
  await cleanupTemporalPatterns(now);
  await cleanupHistory(now);
  await trimEmbeddings();
}

async function cleanupSignals(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.signals! * 24 * 60 * 60 * 1000;
  const expired = await query('signals').byIndex('by-timestamp').below(cutoff, true).execute();
  for (const record of expired) {
    if (record.id !== undefined) await del('signals', record.id);
  }
}

async function cleanupPageSummaries(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.pageSummaries! * 24 * 60 * 60 * 1000;
  const expired = await query('pageSummaries').byIndex('by-extractedAt').below(cutoff, true).execute();
  for (const record of expired) {
    await del('pageSummaries', record.url);
  }
}

async function cleanupFeedback(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.feedback! * 24 * 60 * 60 * 1000;
  const expired = await query('feedback').byIndex('by-timestamp').below(cutoff, true).execute();
  for (const record of expired) {
    if (record.id !== undefined) await del('feedback', record.id);
  }
}

async function cleanupTemporalPatterns(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.temporalPatterns! * 24 * 60 * 60 * 1000;
  const expired = await query('temporalPatterns').byIndex('by-detectedAt').below(cutoff, true).execute();
  for (const record of expired) {
    if (record.id !== undefined) await del('temporalPatterns', record.id);
  }
}

async function cleanupHistory(now: number): Promise<void> {
  const cutoff = now - RETENTION_DAYS.history! * 24 * 60 * 60 * 1000;
  const expired = await query('history').byIndex('by-lastVisit').below(cutoff, true).execute();
  for (const record of expired) {
    await del('history', record.url);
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
