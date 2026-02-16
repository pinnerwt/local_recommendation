import { bulkPut, count, getAll, put } from './db.ts';
import {
  userSignals,
  recommendationHistory,
  userEmbedding,
  feedbackScores,
  trendingContent,
  memoryBackend,
} from '../storage/settings.ts';
import type {
  EmbeddingRecord,
  FeedbackRecord,
  HistoryRecord,
  SignalRecord,
  TrendingContentRecord,
  TopicPreferenceRecord,
  VectorEntryRecord,
} from './stores.ts';
import type { UserSignal } from '../messaging/contracts.ts';
import type { HistoryEntry, TrendingItem } from '../recommendation/candidate-gen.ts';
import type { TopicVector } from './stores.ts';
import { createLogger } from '../logging/logger.ts';

const log = createLogger('memory:migration');
const BATCH_SIZE = 500;

export async function migrateFromChromeStorage(): Promise<void> {
  const backend = await memoryBackend.getValue();
  if (backend !== 'indexeddb') {
    log.info('skipping migration, backend is chrome-storage');
    return;
  }

  try {
    await migrateSignals();
    await migrateHistory();
    await migrateEmbedding();
    await migrateFeedback();
    await migrateTrendingContent();
    await migrateTopicPreferences();
    log.info('migration complete');
  } catch (err) {
    log.error('migration failed, will retry on next startup', err);
    await memoryBackend.setValue('chrome-storage');
  }
}

async function migrateSignals(): Promise<void> {
  if ((await count('signals')) > 0) return;

  const signals = await userSignals.getValue();
  if (signals.length === 0) return;

  const records: SignalRecord[] = signals.map((s: UserSignal) => ({
    type: s.type,
    url: s.url,
    domain: s.domain,
    value: s.value,
    timestamp: s.timestamp,
  }));

  await writeBatched('signals', records);
  const written = await count('signals');
  if (written === records.length) {
    await userSignals.setValue([]);
    log.info('migrated signals', { count: written });
  }
}

async function migrateHistory(): Promise<void> {
  if ((await count('history')) > 0) return;

  const entries = await recommendationHistory.getValue();
  if (entries.length === 0) return;

  const now = Date.now();
  const records: HistoryRecord[] = entries.map((e: HistoryEntry) => ({
    url: e.url,
    title: e.title,
    domain: e.domain,
    topics: e.topics,
    dwellMs: e.dwellMs,
    scrollDepth: e.scrollDepth,
    visitCount: e.visitCount,
    lastVisit: e.lastVisit,
    updatedAt: now,
  }));

  await writeBatched('history', records);
  const written = await count('history');
  if (written === records.length) {
    await recommendationHistory.setValue([]);
    log.info('migrated history', { count: written });
  }
}

async function migrateEmbedding(): Promise<void> {
  if ((await count('embeddings')) > 0) return;

  const vector: TopicVector | undefined = await userEmbedding.getValue();
  if (!vector || Object.keys(vector).length === 0) return;

  const now = Date.now();
  const record: EmbeddingRecord = {
    vector,
    createdAt: now,
    signalCount: 0,
    updatedAt: now,
  };

  await bulkPut('embeddings', [record]);
  const written = await count('embeddings');
  if (written >= 1) {
    await userEmbedding.setValue(undefined);
    log.info('migrated embedding');
  }
}

async function migrateFeedback(): Promise<void> {
  if ((await count('feedback')) > 0) return;

  const scores = await feedbackScores.getValue();
  const entries = Object.entries(scores);
  if (entries.length === 0) return;

  const now = Date.now();
  const records: FeedbackRecord[] = entries.map(([topic, score]) => ({
    type: (score >= 0 ? 'positive' : 'negative') as 'positive' | 'negative',
    topics: [topic],
    url: '',
    timestamp: now,
    updatedAt: now,
  }));

  await writeBatched('feedback', records);
  const written = await count('feedback');
  if (written === records.length) {
    await feedbackScores.setValue({});
    log.info('migrated feedback', { count: written });
  }
}

async function migrateTrendingContent(): Promise<void> {
  if ((await count('trendingContent')) > 0) return;

  const items: TrendingItem[] = await trendingContent.getValue();
  if (items.length === 0) return;

  const now = Date.now();
  const records: TrendingContentRecord[] = items.map((item) => ({
    url: item.url,
    title: item.title,
    domain: item.domain,
    topics: item.topics,
    addedAt: now,
  }));

  await writeBatched('trendingContent', records);
  const written = await count('trendingContent');
  if (written === records.length) {
    await trendingContent.setValue([]);
    log.info('migrated trending content', { count: written });
  }
}

async function migrateTopicPreferences(): Promise<void> {
  if ((await count('vectorEntries')) > 0) return;

  const records = await getAll('topicPreferences') as TopicPreferenceRecord[];
  if (records.length === 0) return;

  for (const record of records) {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    const vectorEntry: VectorEntryRecord = {
      id,
      embedding: record.embedding,
      metadata: {
        label: record.topic,
        weight: record.weight,
        domain: '',
        lastSeen: record.updatedAt,
        modelId: record.modelId,
      },
    };
    await put('vectorEntries', vectorEntry);
  }

  log.info('migrated topic preferences to vector entries', { count: records.length });
}

async function writeBatched<T>(
  storeName: 'signals' | 'history' | 'feedback' | 'trendingContent',
  records: T[],
): Promise<void> {
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const batch = records.slice(i, i + BATCH_SIZE);
    await bulkPut(storeName, batch as never[]);
  }
}
