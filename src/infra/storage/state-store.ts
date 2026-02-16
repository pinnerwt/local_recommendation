import {
  llmConfig,
  domainWhitelist,
  domainBlacklist,
  domainFilterMode,
  featureToggles,
  breathingLightColor,
  breathingLightEnabled,
  muteUntil,
  tokenUsageRecords,
  extractionPlanCache,
  recommendationCheckpoint,
  scorerCheckpoint,
  backendUrl,
  debugMode,
  llmHistory,
  performanceMetrics,
  syncMetadata,
} from './settings.ts';
import {
  licenseToken,
  subscriptionStatus,
  trialActivatedAt,
} from '../subscription/storage.ts';
import type { DomainFilterMode } from './settings.ts';
import type {
  ExtractionPlan,
  FeatureId,
  FeatureToggles,
  LlmConfig,
  LlmHistoryEntry,
  PerformanceMetric,
  TokenUsage,
  UserSignal,
} from '../messaging/contracts.ts';
import type { SubscriptionStatus } from '../subscription/types.ts';
import type { HistoryEntry, TrendingItem } from '../recommendation/candidate-gen.ts';
import type { ScoredCandidate } from '../recommendation/scorer.ts';
import type { TopicVector } from '../recommendation/user-embedding.ts';
import { getAll, clear, bulkPut, count, isDbDisabled, get, put, del } from '../memory/db.ts';
import { safePut } from '../memory/fallback.ts';
import {
  userSignals as chromeUserSignals,
  recommendationHistory as chromeRecommendationHistory,
  userEmbedding as chromeUserEmbedding,
  trendingContent as chromeTrendingContent,
  feedbackScores as chromeFeedbackScores,
} from './settings.ts';
import { query } from '../memory/query.ts';
import type { SignalRecord, HistoryRecord, EmbeddingRecord, FeedbackRecord, TemporalPatternRecord, TrendingContentRecord, TopicPreferenceRecord, VectorEntryRecord } from '../memory/stores.ts';

async function incrementSyncPendingChanges(n: number): Promise<void> {
  try {
    const meta = await syncMetadata.getValue();
    const newCount = meta.pendingChanges + n;
    await syncMetadata.setValue({ ...meta, pendingChanges: newCount });
    if (newCount >= 50) {
      const { sendMessage } = await import('../messaging/contracts.ts');
      await sendMessage('triggerSync', undefined);
    }
  } catch {}
}

export async function getLlmConfig(): Promise<LlmConfig> {
  return llmConfig.getValue();
}

export async function setLlmConfig(config: Partial<LlmConfig>): Promise<void> {
  const current = await llmConfig.getValue();
  await llmConfig.setValue({ ...current, ...config });
}

export async function getFilterMode(): Promise<DomainFilterMode> {
  return domainFilterMode.getValue();
}

export async function setFilterMode(mode: DomainFilterMode): Promise<void> {
  await domainFilterMode.setValue(mode);
}

async function getActiveList() {
  const mode = await domainFilterMode.getValue();
  return mode === 'blacklist'
    ? { storage: domainBlacklist, invert: true }
    : { storage: domainWhitelist, invert: false };
}

export async function isDomainWhitelisted(domain: string): Promise<boolean> {
  const { storage, invert } = await getActiveList();
  const list = await storage.getValue();
  const found = list.includes(domain);
  return invert ? !found : found;
}

export async function toggleDomain(domain: string): Promise<boolean> {
  const { storage } = await getActiveList();
  const list = await storage.getValue();
  const idx = list.indexOf(domain);
  if (idx >= 0) {
    list.splice(idx, 1);
    await storage.setValue(list);
    return false;
  }
  await storage.setValue([...list, domain]);
  return true;
}

export async function getWhitelistedDomains(): Promise<string[]> {
  const { storage } = await getActiveList();
  return storage.getValue();
}

export async function getFeatureToggles(): Promise<FeatureToggles> {
  return featureToggles.getValue();
}

export async function toggleFeature(
  featureId: FeatureId,
  enabled: boolean,
): Promise<void> {
  const current = await featureToggles.getValue();
  await featureToggles.setValue({ ...current, [featureId]: enabled });
}

export async function getSubscriptionStatus(): Promise<SubscriptionStatus> {
  return subscriptionStatus.getValue();
}

export async function setSubscriptionStatus(status: SubscriptionStatus): Promise<void> {
  await subscriptionStatus.setValue(status);
}

export async function getLicenseToken(): Promise<string> {
  return licenseToken.getValue();
}

export async function setLicenseToken(token: string): Promise<void> {
  await licenseToken.setValue(token);
}

export async function getTrialActivatedAt(): Promise<number | null> {
  return trialActivatedAt.getValue();
}

export async function setTrialActivatedAt(timestamp: number | null): Promise<void> {
  await trialActivatedAt.setValue(timestamp);
}

export async function getBackendUrl(): Promise<string> {
  return backendUrl.getValue();
}

export async function setBackendUrl(url: string): Promise<void> {
  await backendUrl.setValue(url);
}

export async function getBreathingLightColor(): Promise<string> {
  return breathingLightColor.getValue();
}

export async function setBreathingLightColor(color: string): Promise<void> {
  await breathingLightColor.setValue(color);
}

export async function isBreathingLightEnabled(): Promise<boolean> {
  return breathingLightEnabled.getValue();
}

export async function setBreathingLightEnabled(enabled: boolean): Promise<void> {
  await breathingLightEnabled.setValue(enabled);
}

export async function muteDomain(
  domain: string,
  durationMs: number,
): Promise<void> {
  const current = await muteUntil.getValue();
  await muteUntil.setValue({
    ...current,
    [domain]: Date.now() + durationMs,
  });
}

export async function isDomainMuted(domain: string): Promise<boolean> {
  const mutes = await muteUntil.getValue();
  const until = mutes[domain];
  if (!until) return false;
  if (Date.now() >= until) {
    const updated = { ...mutes };
    delete updated[domain];
    await muteUntil.setValue(updated);
    return false;
  }
  return true;
}

export function watchDomainWhitelist(
  callback: (newValue: string[], oldValue: string[]) => void,
) {
  return domainWhitelist.watch((newVal, oldVal) => {
    callback(newVal ?? [], oldVal ?? []);
  });
}

export function watchFeatureToggles(
  callback: (newValue: FeatureToggles, oldValue: FeatureToggles) => void,
) {
  return featureToggles.watch((newVal, oldVal) => {
    callback(
      newVal ?? ({} as FeatureToggles),
      oldVal ?? ({} as FeatureToggles),
    );
  });
}

export async function appendTokenUsageRecord(usage: TokenUsage): Promise<void> {
  const records = await tokenUsageRecords.getValue();
  await tokenUsageRecords.setValue([...records, usage]);
}

export async function getTokenUsageRecords(): Promise<TokenUsage[]> {
  return tokenUsageRecords.getValue();
}

export async function getCachedExtractionPlan(
  domain: string,
): Promise<ExtractionPlan | null> {
  const cache = await extractionPlanCache.getValue();
  return cache[domain] ?? null;
}

export async function setCachedExtractionPlan(
  domain: string,
  plan: ExtractionPlan,
): Promise<void> {
  const cache = await extractionPlanCache.getValue();
  await extractionPlanCache.setValue({
    ...cache,
    [domain]: plan,
  });
}

export async function appendUserSignal(signal: UserSignal): Promise<void> {
  await safePut('signals', signal as SignalRecord);
}

export async function getUserSignals(): Promise<UserSignal[]> {
  if (isDbDisabled()) return chromeUserSignals.getValue();
  return getAll('signals');
}

export async function querySignalsByTimeRange(from: number, to: number): Promise<SignalRecord[]> {
  return query('signals').byIndex('by-timestamp').range(from, to).execute();
}

export async function querySignalsByDomain(
  domain: string,
  from?: number,
  to?: number,
): Promise<SignalRecord[]> {
  if (from !== undefined && to !== undefined) {
    return query('signals')
      .byIndex('by-domain-timestamp')
      .range([domain, from], [domain, to])
      .execute();
  }
  return query('signals').byIndex('by-domain').equals(domain).execute();
}

export async function getRecentHistory(): Promise<HistoryEntry[]> {
  if (isDbDisabled()) return chromeRecommendationHistory.getValue();
  const records = await getAll('history');
  return records.map(historyRecordToEntry);
}

export async function setRecentHistory(history: HistoryEntry[]): Promise<void> {
  await clear('history');
  const now = Date.now();
  const records: HistoryRecord[] = history.map((entry) => ({
    ...entry,
    updatedAt: now,
  }));
  if (records.length > 0) {
    await bulkPut('history', records);
    await incrementSyncPendingChanges(records.length);
  }
}

export async function queryHistoryByDomain(domain: string): Promise<HistoryRecord[]> {
  return query('history').byIndex('by-domain').equals(domain).execute();
}

export async function queryRecentHistory(days: number): Promise<HistoryRecord[]> {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return query('history').byIndex('by-lastVisit').above(cutoff, false).execute();
}

export async function getUserEmbedding(): Promise<TopicVector | undefined> {
  if (isDbDisabled()) return chromeUserEmbedding.getValue();
  const latest = await getLatestEmbedding();
  return latest?.vector;
}

export async function setUserEmbedding(vector: TopicVector): Promise<void> {
  const now = Date.now();
  const existing = await getAll('embeddings');
  const version = existing.length > 0
    ? Math.max(...existing.map((e) => e.version ?? 0)) + 1
    : 1;
  const signalCount = await count('signals');
  await safePut('embeddings', {
    version,
    vector,
    createdAt: now,
    signalCount,
    updatedAt: now,
  });
  await incrementSyncPendingChanges(1);
}

export async function getLatestEmbedding(): Promise<EmbeddingRecord | undefined> {
  if (isDbDisabled()) return undefined;
  const results = await query('embeddings')
    .byIndex('by-createdAt')
    .desc()
    .limit(1)
    .execute();
  return results[0];
}

export async function getTrendingContent(): Promise<TrendingItem[]> {
  if (isDbDisabled()) return chromeTrendingContent.getValue();
  const records = await getAll('trendingContent');
  return records.map((r) => ({
    url: r.url,
    title: r.title,
    domain: r.domain,
    topics: r.topics,
  }));
}

export async function setTrendingContent(items: TrendingItem[]): Promise<void> {
  await clear('trendingContent');
  const now = Date.now();
  const records: TrendingContentRecord[] = items.map((item) => ({
    url: item.url,
    title: item.title,
    domain: item.domain,
    topics: item.topics,
    addedAt: now,
  }));
  if (records.length > 0) {
    await bulkPut('trendingContent', records);
  }
}

export async function getFeedbackScores(): Promise<Record<string, number>> {
  if (isDbDisabled()) return chromeFeedbackScores.getValue();
  const records = await getAll('feedback');
  const scores: Record<string, number> = {};
  for (const record of records) {
    for (const topic of record.topics) {
      const sign = record.type === 'positive' ? 1 : -1;
      scores[topic] = (scores[topic] ?? 0) + sign * 1;
    }
  }
  return scores;
}

export async function setFeedbackScores(scores: Record<string, number>): Promise<void> {
  await clear('feedback');
  const now = Date.now();
  const records: FeedbackRecord[] = Object.entries(scores).map(([topic, score]) => ({
    type: score >= 0 ? 'positive' as const : 'negative' as const,
    topics: [topic],
    url: '',
    timestamp: now,
    updatedAt: now,
  }));
  if (records.length > 0) {
    await bulkPut('feedback', records);
    await incrementSyncPendingChanges(records.length);
  }
}

export async function queryFeedbackByTimeRange(from: number, to: number): Promise<FeedbackRecord[]> {
  return query('feedback').byIndex('by-timestamp').range(from, to).execute();
}

export async function setTemporalPatterns(patterns: TemporalPatternRecord[]): Promise<void> {
  await clear('temporalPatterns');
  if (patterns.length > 0) {
    await bulkPut('temporalPatterns', patterns);
  }
}

export async function getTemporalPatterns(): Promise<TemporalPatternRecord[]> {
  return getAll('temporalPatterns');
}

function historyRecordToEntry(record: HistoryRecord): HistoryEntry {
  return {
    url: record.url,
    title: record.title,
    domain: record.domain,
    topics: record.topics,
    dwellMs: record.dwellMs,
    scrollDepth: record.scrollDepth,
    visitCount: record.visitCount,
    lastVisit: record.lastVisit,
  };
}

export async function getRecommendationCheckpoint(): Promise<
  { stage: string; data: unknown } | undefined
> {
  return recommendationCheckpoint.getValue();
}

export async function setRecommendationCheckpoint(
  checkpoint: { stage: string; data: unknown },
): Promise<void> {
  await recommendationCheckpoint.setValue(checkpoint);
}

export async function getScorerCheckpoint(): Promise<
  { batchIndex: number; scored: ScoredCandidate[] } | undefined
> {
  return scorerCheckpoint.getValue();
}

export async function setScorerCheckpoint(
  checkpoint: { batchIndex: number; scored: ScoredCandidate[]; version?: number },
): Promise<void> {
  await scorerCheckpoint.setValue(checkpoint);
}

export async function getDebugMode(): Promise<boolean> {
  return debugMode.getValue();
}

export async function setDebugMode(enabled: boolean): Promise<void> {
  await debugMode.setValue(enabled);
}

const LLM_HISTORY_CAP = 100;
const PERF_METRICS_CAP = 200;

export async function appendLlmHistoryEntry(entry: LlmHistoryEntry): Promise<void> {
  const existing = await llmHistory.getValue();
  const merged = [...existing, entry];
  const trimmed = merged.length > LLM_HISTORY_CAP
    ? merged.slice(merged.length - LLM_HISTORY_CAP)
    : merged;
  await llmHistory.setValue(trimmed);
}

export async function appendPerformanceMetric(metric: PerformanceMetric): Promise<void> {
  const existing = await performanceMetrics.getValue();
  const merged = [...existing, metric];
  const trimmed = merged.length > PERF_METRICS_CAP
    ? merged.slice(merged.length - PERF_METRICS_CAP)
    : merged;
  await performanceMetrics.setValue(trimmed);
}

export async function getLlmHistory(): Promise<LlmHistoryEntry[]> {
  return llmHistory.getValue();
}

export async function getPerformanceMetrics(): Promise<PerformanceMetric[]> {
  return performanceMetrics.getValue();
}

export async function getAllTopicPreferences(): Promise<TopicPreferenceRecord[]> {
  return getAll('topicPreferences');
}

export async function getTopicPreference(topic: string): Promise<TopicPreferenceRecord | undefined> {
  return get('topicPreferences', topic);
}

export async function putTopicPreference(record: TopicPreferenceRecord): Promise<void> {
  await put('topicPreferences', record);
}

export async function deleteTopicPreference(topic: string): Promise<void> {
  await del('topicPreferences', topic);
}

export async function clearTopicPreferences(): Promise<void> {
  await clear('topicPreferences');
}

// ── Vector Entries ───────────────────────────────────────────────────

export async function getAllVectorEntries(): Promise<VectorEntryRecord[]> {
  return getAll('vectorEntries');
}

export async function putVectorEntry(record: VectorEntryRecord): Promise<void> {
  await put('vectorEntries', record);
}

export async function deleteVectorEntry(id: string): Promise<void> {
  await del('vectorEntries', id);
}

export async function clearVectorEntries(): Promise<void> {
  await clear('vectorEntries');
}
