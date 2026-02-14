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
  userSignals,
  recommendationHistory,
  userEmbedding,
  trendingContent,
  feedbackScores,
  recommendationCheckpoint,
  scorerCheckpoint,
  backendUrl,
  debugMode,
  llmHistory,
  performanceMetrics,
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
  const signals = await userSignals.getValue();
  await userSignals.setValue([...signals, signal]);
}

export async function getUserSignals(): Promise<UserSignal[]> {
  return userSignals.getValue();
}

export async function getRecentHistory(): Promise<HistoryEntry[]> {
  return recommendationHistory.getValue();
}

export async function setRecentHistory(history: HistoryEntry[]): Promise<void> {
  await recommendationHistory.setValue(history);
}

export async function getUserEmbedding(): Promise<TopicVector | undefined> {
  return userEmbedding.getValue();
}

export async function setUserEmbedding(vector: TopicVector): Promise<void> {
  await userEmbedding.setValue(vector);
}

export async function getTrendingContent(): Promise<TrendingItem[]> {
  return trendingContent.getValue();
}

export async function setTrendingContent(items: TrendingItem[]): Promise<void> {
  await trendingContent.setValue(items);
}

export async function getFeedbackScores(): Promise<Record<string, number>> {
  return feedbackScores.getValue();
}

export async function setFeedbackScores(scores: Record<string, number>): Promise<void> {
  await feedbackScores.setValue(scores);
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
  checkpoint: { batchIndex: number; scored: ScoredCandidate[] },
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
