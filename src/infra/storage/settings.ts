import { storage } from 'wxt/utils/storage';
import type {
  ExtractionPlan,
  FeatureToggles,
  LlmConfig,
  LlmHistoryEntry,
  PerformanceMetric,
  TokenUsage,
  UserSignal,
} from '../messaging/contracts.ts';
import type { HistoryEntry, TrendingItem } from '../recommendation/candidate-gen.ts';
import type { ScoredCandidate } from '../recommendation/scorer.ts';
import type { TopicVector } from '../memory/stores.ts';

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  url: '',
  apiKey: '',
  model: '',
};

export const DEFAULT_FEATURE_TOGGLES: FeatureToggles = {
  'predictive-preload': true,
  'web-summaries': true,
  'auto-interactions': true,
  'content-filter': true,
  'discovery-feed': true,
  'temporal-routines': true,
  'intent-labeling': true,
  'browser-agent': true,
};

export const llmConfig = storage.defineItem<LlmConfig>('local:llmConfig', {
  fallback: DEFAULT_LLM_CONFIG,
});

export const domainWhitelist = storage.defineItem<string[]>(
  'local:domainWhitelist',
  { fallback: [] },
);

export const domainBlacklist = storage.defineItem<string[]>(
  'local:domainBlacklist',
  { fallback: [] },
);

export type DomainFilterMode = 'whitelist' | 'blacklist';

export const domainFilterMode = storage.defineItem<DomainFilterMode>(
  'local:domainFilterMode',
  { fallback: 'whitelist' },
);

export const featureToggles = storage.defineItem<FeatureToggles>(
  'local:featureToggles',
  { fallback: DEFAULT_FEATURE_TOGGLES },
);

export const breathingLightColor = storage.defineItem<string>(
  'local:breathingLightColor',
  { fallback: '#3b82f6' },
);

export const breathingLightEnabled = storage.defineItem<boolean>(
  'local:breathingLightEnabled',
  { fallback: true },
);

export const showYellowBadges = storage.defineItem<boolean>(
  'local:showYellowBadges',
  { fallback: false },
);

export const muteUntil = storage.defineItem<Record<string, number>>(
  'session:muteUntil',
  { fallback: {} },
);

export const tokenUsageRecords = storage.defineItem<TokenUsage[]>(
  'local:tokenUsageRecords',
  { fallback: [] },
);

export const extractionPlanCache = storage.defineItem<Record<string, ExtractionPlan>>(
  'local:extractionPlanCache',
  { fallback: {} },
);

/** @deprecated Migration-only. Data now stored in IndexedDB `signals` store. */
export const userSignals = storage.defineItem<UserSignal[]>(
  'local:userSignals',
  { fallback: [] },
);

/** @deprecated Migration-only. Data now stored in IndexedDB `history` store. */
export const recommendationHistory = storage.defineItem<HistoryEntry[]>(
  'local:recommendationHistory',
  { fallback: [] },
);

/** @deprecated Migration-only. Data now stored in IndexedDB `embeddings` store. */
export const userEmbedding = storage.defineItem<TopicVector | undefined>(
  'local:userEmbedding',
  { fallback: undefined },
);

/** @deprecated Migration-only. Data now stored in IndexedDB `trendingContent` store. */
export const trendingContent = storage.defineItem<TrendingItem[]>(
  'local:trendingContent',
  { fallback: [] },
);

/** @deprecated Migration-only. Data now stored in IndexedDB `feedback` store. */
export const feedbackScores = storage.defineItem<Record<string, number>>(
  'local:feedbackScores',
  { fallback: {} },
);

export const recommendationCheckpoint = storage.defineItem<
  { stage: string; data: unknown } | undefined
>('session:recommendationCheckpoint', {
  fallback: undefined,
});

export const scorerCheckpoint = storage.defineItem<
  { batchIndex: number; scored: ScoredCandidate[] } | undefined
>('session:scorerCheckpoint', {
  fallback: undefined,
});

export const backendUrl = storage.defineItem<string>('local:backendUrl', {
  fallback: 'https://api.thisisallyouneed.app',
});

export interface DebugLogEntry {
  level: string;
  component: string;
  message: string;
  data?: unknown;
  timestamp: number;
}

export const debugMode = storage.defineItem<boolean>('local:debugMode', {
  fallback: false,
});

export const debugLogs = storage.defineItem<DebugLogEntry[]>(
  'session:debugLogs',
  { fallback: [] },
);

export const llmHistory = storage.defineItem<LlmHistoryEntry[]>(
  'session:llmHistory',
  { fallback: [] },
);

export const performanceMetrics = storage.defineItem<PerformanceMetric[]>(
  'session:performanceMetrics',
  { fallback: [] },
);

export type MemoryBackend = 'indexeddb' | 'chrome-storage';

export const memoryBackend = storage.defineItem<MemoryBackend>(
  'local:memoryBackend',
  { fallback: 'indexeddb' },
);

export const lastCleanupAt = storage.defineItem<number>(
  'local:lastCleanupAt',
  { fallback: 0 },
);

export interface SyncMetadata {
  lastSyncTimestamp: number;
  lastPullTimestamp: number;
  lastSyncStatus: 'success' | 'failed' | 'pending' | 'never';
  lastSyncError: string | null;
  pendingChanges: number;
}

export interface SyncQueueEntry {
  storeName: string;
  record: unknown;
  queuedAt: number;
}

export const syncQueue = storage.defineItem<SyncQueueEntry[]>(
  'session:syncQueue',
  { fallback: [] },
);

const SYNC_QUEUE_MAX = 5000;

export async function appendToSyncQueue(entries: SyncQueueEntry[]): Promise<void> {
  const current = await syncQueue.getValue();
  const combined = [...current, ...entries];
  if (combined.length > SYNC_QUEUE_MAX) {
    combined.splice(0, combined.length - SYNC_QUEUE_MAX);
  }
  await syncQueue.setValue(combined);
}

export async function clearSyncQueue(): Promise<void> {
  await syncQueue.setValue([]);
}

export const syncMetadata = storage.defineItem<SyncMetadata>(
  'local:syncMetadata',
  {
    fallback: {
      lastSyncTimestamp: 0,
      lastPullTimestamp: 0,
      lastSyncStatus: 'never',
      lastSyncError: null,
      pendingChanges: 0,
    },
  },
);
