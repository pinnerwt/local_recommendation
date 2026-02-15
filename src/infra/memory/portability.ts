import { getAll, clear, bulkPut, count } from './db.ts';
import type {
  SignalRecord,
  HistoryRecord,
  PageSummaryRecord,
  TemporalPatternRecord,
  FeedbackRecord,
  EmbeddingRecord,
  StoreName,
} from './stores.ts';
import { STORE_NAMES, DB_VERSION } from './stores.ts';

export interface ExportMeta {
  version: number;
  schemaVersion: number;
  exportedAt: string;
  counts: Record<StoreName, number>;
}

export interface ExportedData {
  _meta: ExportMeta;
  signals: SignalRecord[];
  history: HistoryRecord[];
  pageSummaries: PageSummaryRecord[];
  temporalPatterns: TemporalPatternRecord[];
  feedback: FeedbackRecord[];
  embeddings: EmbeddingRecord[];
}

export async function exportAllData(): Promise<ExportedData> {
  const signals = await getAll('signals');
  const history = await getAll('history');
  const pageSummaries = await getAll('pageSummaries');
  const temporalPatterns = await getAll('temporalPatterns');
  const feedback = await getAll('feedback');
  const embeddings = await getAll('embeddings');

  return {
    _meta: {
      version: 1,
      schemaVersion: DB_VERSION,
      exportedAt: new Date().toISOString(),
      counts: {
        signals: signals.length,
        history: history.length,
        pageSummaries: pageSummaries.length,
        temporalPatterns: temporalPatterns.length,
        feedback: feedback.length,
        embeddings: embeddings.length,
      },
    },
    signals,
    history,
    pageSummaries,
    temporalPatterns,
    feedback,
    embeddings,
  };
}

export async function importData(
  data: ExportedData,
  selectedStores: StoreName[],
): Promise<void> {
  if (!data._meta || typeof data._meta.version !== 'number') {
    throw new Error('Invalid export format: missing _meta.version');
  }

  for (const storeName of selectedStores) {
    const records = data[storeName];
    if (!Array.isArray(records)) continue;
    if (records.length === 0) continue;

    switch (storeName) {
      case 'signals':
        await bulkPut('signals', records as SignalRecord[]);
        break;
      case 'history':
        await bulkPut('history', records as HistoryRecord[]);
        break;
      case 'pageSummaries':
        await bulkPut('pageSummaries', records as PageSummaryRecord[]);
        break;
      case 'temporalPatterns':
        await bulkPut('temporalPatterns', records as TemporalPatternRecord[]);
        break;
      case 'feedback':
        await bulkPut('feedback', records as FeedbackRecord[]);
        break;
      case 'embeddings':
        await bulkPut('embeddings', records as EmbeddingRecord[]);
        break;
    }
  }
}

export async function deleteAllData(
  includeCloud: boolean,
  deleteRemote?: () => Promise<void>,
): Promise<void> {
  for (const storeName of STORE_NAMES) {
    await clear(storeName);
  }

  if (includeCloud && deleteRemote) {
    await deleteRemote();
  }
}

export async function getStorageStats(): Promise<Record<StoreName, number>> {
  const stats: Record<string, number> = {};
  for (const storeName of STORE_NAMES) {
    stats[storeName] = await count(storeName);
  }
  return stats as Record<StoreName, number>;
}
