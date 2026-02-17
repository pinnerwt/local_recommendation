import { getAll, get, clear, bulkPut, put, count } from './db.ts';
import { query } from './query.ts';
import type {
  SignalRecord,
  HistoryRecord,
  PageSummaryRecord,
  TemporalPatternRecord,
  FeedbackRecord,
  EmbeddingRecord,
  TrendingContentRecord,
  TopicPreferenceRecord,
  VectorEntryRecord,
  EmotionPreferenceRecord,
  StoreName,
} from './stores.ts';
import { STORE_NAMES, DB_VERSION } from './stores.ts';
import {
  userSignals,
  recommendationHistory,
  userEmbedding,
  feedbackScores,
  trendingContent as trendingContentStorage,
  syncMetadata,
  domainWhitelist,
  domainBlacklist,
  featureToggles,
  breathingLightEnabled,
  showYellowBadges,
  lastCleanupAt,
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
  trendingContent: TrendingContentRecord[];
  topicPreferences: TopicPreferenceRecord[];
  vectorEntries: VectorEntryRecord[];
  emotionPreferences: EmotionPreferenceRecord[];
  chromeStorage?: Record<string, unknown>;
}

function getExtensionVersion(): string {
  try {
    return chrome.runtime.getManifest().version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export async function exportAllDataAsJson(): Promise<string> {
  const storeNames = ['signals', 'history', 'pageSummaries', 'temporalPatterns', 'feedback', 'embeddings', 'trendingContent', 'vectorEntries', 'emotionPreferences'] as const;
  const counts: Record<string, number> = {};
  const parts: string[] = [];

  for (const name of storeNames) {
    const records = await getAll(name);
    counts[name] = records.length;
    parts.push(`"${name}":${JSON.stringify(records)}`);
  }

   let chromeStoragePart = '"chromeStorage":{}';
   try {
     const cs: Record<string, unknown> = {};
     cs.whitelistedDomains = await domainWhitelist.getValue();
     cs.blacklistedDomains = await domainBlacklist.getValue();
     cs.featureToggles = await featureToggles.getValue();
     cs.breathingLightEnabled = await breathingLightEnabled.getValue();
     cs.showYellowBadges = await showYellowBadges.getValue();
     chromeStoragePart = `"chromeStorage":${JSON.stringify(cs)}`;
   } catch {}

  const meta: ExportMeta = {
    version: 1,
    schemaVersion: DB_VERSION,
    extensionVersion: getExtensionVersion(),
    exportedAt: new Date().toISOString(),
    counts: counts as Record<StoreName, number>,
  };

  return `{"_meta":${JSON.stringify(meta)},${parts.join(',')},${chromeStoragePart}}`;
}

export async function exportAllData(): Promise<ExportedData> {
  const signals = await getAll('signals');
  const history = await getAll('history');
  const pageSummaries = await getAll('pageSummaries');
  const temporalPatterns = await getAll('temporalPatterns');
  const feedback = await getAll('feedback');
  const embeddings = await getAll('embeddings');
  const trendingContentRecords = await getAll('trendingContent');
  const topicPreferencesRecords = await getAll('topicPreferences');
  const vectorEntriesRecords = await getAll('vectorEntries');
  const emotionPreferencesRecords = await getAll('emotionPreferences');

   const chromeStorage: Record<string, unknown> = {};
   try {
     chromeStorage.whitelistedDomains = await domainWhitelist.getValue();
     chromeStorage.blacklistedDomains = await domainBlacklist.getValue();
     chromeStorage.featureToggles = await featureToggles.getValue();
     chromeStorage.breathingLightEnabled = await breathingLightEnabled.getValue();
     chromeStorage.showYellowBadges = await showYellowBadges.getValue();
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
        trendingContent: trendingContentRecords.length,
        topicPreferences: topicPreferencesRecords.length,
        vectorEntries: vectorEntriesRecords.length,
        emotionPreferences: emotionPreferencesRecords.length,
      },
    },
    signals,
    history,
    pageSummaries,
    temporalPatterns,
    feedback,
    embeddings,
    trendingContent: trendingContentRecords,
    topicPreferences: topicPreferencesRecords,
    vectorEntries: vectorEntriesRecords,
    emotionPreferences: emotionPreferencesRecords,
    chromeStorage,
  };
}

export interface ImportResult {
  imported: number;
  skipped: number;
  failed: number;
}

export async function importData(
  data: ExportedData,
  selectedStores: StoreName[],
): Promise<ImportResult> {
  if (!data._meta || typeof data._meta.version !== 'number') {
    throw new Error('Invalid export format: missing _meta.version');
  }

  if (typeof data._meta.schemaVersion === 'number' && data._meta.schemaVersion > DB_VERSION) {
    throw new Error(`Incompatible schema version: export is v${data._meta.schemaVersion}, current is v${DB_VERSION}`);
  }

  let imported = 0;
  let skipped = 0;
  let failed = 0;

  for (const storeName of selectedStores) {
    const records = data[storeName];
    if (!Array.isArray(records)) continue;
    if (records.length === 0) continue;

    switch (storeName) {
      case 'signals':
        for (const record of records as SignalRecord[]) {
          try {
            const matches = await query('signals')
              .byIndex('by-timestamp')
              .equals(record.timestamp)
              .execute();
            const isDuplicate = matches.some(
              (m) => m.url === record.url && m.type === record.type,
            );
            if (!isDuplicate) {
              await put('signals', record);
              imported++;
            } else {
              skipped++;
            }
          } catch { failed++; }
        }
        break;
      case 'history':
        for (const record of records as HistoryRecord[]) {
          try {
            const existing = await get('history', record.url);
            if (!existing || record.lastVisit > existing.lastVisit) {
              await put('history', record);
              imported++;
            } else {
              skipped++;
            }
          } catch { failed++; }
        }
        break;
      case 'pageSummaries':
        await bulkPut('pageSummaries', records as PageSummaryRecord[]);
        imported += records.length;
        break;
      case 'temporalPatterns':
        await bulkPut('temporalPatterns', records as TemporalPatternRecord[]);
        imported += records.length;
        break;
      case 'feedback':
        for (const record of records as FeedbackRecord[]) {
          try {
            const matches = await query('feedback')
              .byIndex('by-timestamp')
              .equals(record.timestamp)
              .execute();
            const isDuplicate = matches.some(
              (m) => m.url === record.url && m.type === record.type,
            );
            if (!isDuplicate) {
              await put('feedback', record);
              imported++;
            } else {
              skipped++;
            }
          } catch { failed++; }
        }
        break;
      case 'embeddings':
        for (const record of records as EmbeddingRecord[]) {
          try {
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
            imported++;
          } catch { failed++; }
        }
        break;
      case 'trendingContent':
        await bulkPut('trendingContent', records as TrendingContentRecord[]);
        imported += records.length;
        break;
      case 'vectorEntries':
        for (const record of records as VectorEntryRecord[]) {
          try {
            const existing = await get('vectorEntries', record.id);
            if (!existing) {
              await put('vectorEntries', record);
              imported++;
            } else {
              skipped++;
            }
          } catch { failed++; }
        }
        break;
      case 'emotionPreferences':
        await bulkPut('emotionPreferences', records as EmotionPreferenceRecord[]);
        imported += records.length;
        break;
      case 'topicPreferences': {
        const existingCount = await count('vectorEntries');
        if (existingCount > 0) {
          skipped += records.length;
          break;
        }
        for (const record of records as TopicPreferenceRecord[]) {
          try {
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
            imported++;
          } catch { failed++; }
        }
        break;
      }
    }
  }

  return { imported, skipped, failed };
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
    await trendingContentStorage.setValue([]);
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

export interface StorageStats {
  counts: Record<StoreName, number>;
  usageMB: number;
  quotaMB: number;
  quotaPercent: number;
  lastCleanupAt: number;
}

export async function getStorageStats(): Promise<StorageStats> {
  const counts: Record<string, number> = {};
  for (const storeName of STORE_NAMES) {
    counts[storeName] = await count(storeName);
  }

  let usageMB = 0;
  let quotaMB = 0;
  let quotaPercent = 0;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      const usage = estimate.usage ?? 0;
      const quota = estimate.quota ?? 1;
      usageMB = Math.round((usage / (1024 * 1024)) * 100) / 100;
      quotaMB = Math.round((quota / (1024 * 1024)) * 100) / 100;
      quotaPercent = Math.round((usage / quota) * 10000) / 100;
    } catch {}
  }

  let cleanupTime = 0;
  try { cleanupTime = await lastCleanupAt.getValue(); } catch {}

  return { counts: counts as Record<StoreName, number>, usageMB, quotaMB, quotaPercent, lastCleanupAt: cleanupTime };
}
