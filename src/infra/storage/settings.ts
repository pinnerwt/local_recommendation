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
import type { TopicVector } from '../recommendation/user-embedding.ts';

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

export const userSignals = storage.defineItem<UserSignal[]>(
  'local:userSignals',
  { fallback: [] },
);

export const recommendationHistory = storage.defineItem<HistoryEntry[]>(
  'local:recommendationHistory',
  { fallback: [] },
);

export const userEmbedding = storage.defineItem<TopicVector | undefined>(
  'local:userEmbedding',
  { fallback: undefined },
);

export const trendingContent = storage.defineItem<TrendingItem[]>(
  'local:trendingContent',
  { fallback: [] },
);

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
