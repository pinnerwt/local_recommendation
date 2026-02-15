import { getAll, get, clear, bulkPut, put, count } from './db.ts';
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
import {
  userSignals,
  recommendationHistory,
  userEmbedding,
  feedbackScores,
  syncMetadata,
  domainWhitelist,
  domainBlacklist,
  featureToggles,
} from '../storage/settings.ts';

export interface ExportMeta {
  version: number;
  schemaVersion: number;
  extensionVersion: string;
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
  chromeStorage?: Record<string, unknown>;
}

function getExtensionVersion(): string {
  try {
    return chrome.runtime.getManifest().version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export async function exportAllData(): Promise<ExportedData> {
  const signals = await getAll('signals');
  const history = await getAll('history');
  const pageSummaries = await getAll('pageSummaries');
  const temporalPatterns = await getAll('temporalPatterns');
  const feedback = await getAll('feedback');
  const embeddings = await getAll('embeddings');

  const chromeStorage: Record<string, unknown> = {};
  try {
    chromeStorage.whitelistedDomains = await domainWhitelist.getValue();
    chromeStorage.blacklistedDomains = await domainBlacklist.getValue();
    chromeStorage.featureToggles = await featureToggles.getValue();
  } catch {}

  return {
    _meta: {
      version: 1,
      schemaVersion: DB_VERSION,
      extensionVersion: getExtensionVersion(),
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
    chromeStorage,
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
        for (const record of records as HistoryRecord[]) {
          const existing = await get('history', record.url);
          if (!existing || record.lastVisit > existing.lastVisit) {
            await put('history', record);
          }
        }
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
        for (const record of records as EmbeddingRecord[]) {
          const version = record.version ?? 0;
          const existing = version ? await get('embeddings', version) : undefined;
          if (existing) {
            const mergedVector: Record<string, number> = { ...existing.vector };
            for (const [topic, weight] of Object.entries(record.vector)) {
              mergedVector[topic] = ((mergedVector[topic] ?? 0) + weight) / 2;
            }
            await put('embeddings', {
              ...record,
              vector: mergedVector,
              signalCount: (existing.signalCount ?? 0) + (record.signalCount ?? 0),
            });
          } else {
            await put('embeddings', record);
          }
        }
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

  try {
    await userSignals.setValue([]);
    await recommendationHistory.setValue([]);
    await userEmbedding.setValue(undefined);
    await feedbackScores.setValue({});
  } catch {}

  if (includeCloud) {
    if (deleteRemote) {
      await deleteRemote();
    }
    try {
      await syncMetadata.setValue({
        lastSyncTimestamp: 0,
        lastPullTimestamp: 0,
        lastSyncStatus: 'never',
        lastSyncError: null,
        pendingChanges: 0,
      });
    } catch {}
  }
}

export async function getStorageStats(): Promise<Record<StoreName, number>> {
  const stats: Record<string, number> = {};
  for (const storeName of STORE_NAMES) {
    stats[storeName] = await count(storeName);
  }
  return stats as Record<StoreName, number>;
}
