import { onMessage as rpcOnMessage } from '../../infra/messaging/rpc.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { withRetry } from '../../infra/retry.ts';
import { measureAsync } from '../../infra/performance/measure.ts';
import type {
  BrowsingContext,
  CompletionRequest,
  ExtractionPlan,
  LlmHistoryEntry,
  ProtocolMap,
  RecommendedPage,
  TokenUsage,
  UserSignal,
} from '../../infra/messaging/contracts.ts';
import {
  isDomainWhitelisted,
  toggleDomain,
  getWhitelistedDomains,
  muteDomain,
  isDomainMuted,
  getFeatureToggles,
  toggleFeature,
  getLlmConfig,
  setLlmConfig,
  getBreathingLightColor,
  setBreathingLightColor,
  isBreathingLightEnabled,
  setBreathingLightEnabled,
  isShowYellowBadges,
  setShowYellowBadges,
  getTokenUsageRecords,
  appendTokenUsageRecord,
  getCachedExtractionPlan,
  setCachedExtractionPlan,
  appendUserSignal,
  queryRecentHistory,
  getTrendingContent,
  getFeedbackScores,
  getRecommendationCheckpoint,
  setRecommendationCheckpoint,
  getScorerCheckpoint,
  setScorerCheckpoint,
  getSubscriptionStatus,
  setSubscriptionStatus,
  getLicenseToken,
  setLicenseToken,
  getTrialActivatedAt,
  setTrialActivatedAt,
  getBackendUrl,
  getFilterMode,
  setFilterMode,
  getLlmHistory,
  getPerformanceMetrics,
  appendLlmHistoryEntry,
   getAllVectorEntries,
   putVectorEntry,
   deleteVectorEntry,
   clearVectorEntries,
 } from '../../infra/storage/state-store.ts';
import { debugLogs, syncMetadata } from '../../infra/storage/settings.ts';
import {
  exportAllDataAsJson,
  importData as importDataFn,
  deleteAllData as deleteAllDataFn,
  getStorageStats as getStorageStatsFn,
  type ExportedData as ExportedDataType,
} from '../../infra/memory/portability.ts';
import type { StoreName } from '../../infra/memory/stores.ts';
import { get as dbGet, put as dbPut } from '../../infra/memory/db.ts';
import { executeSyncCycle, deleteRemoteData } from './sync-runner.ts';
import {
  isLicenseCacheValid,
  shouldRefreshLicense,
} from '../../infra/subscription/license.ts';
import { DEFAULT_SUBSCRIPTION_STATUS } from '../../infra/subscription/storage.ts';
import { FREE_FEATURES, ALL_FEATURES, PREMIUM_FEATURES } from '../../infra/subscription/constants.ts';
import type { SubscriptionStatus, SubscriptionTier } from '../../infra/subscription/types.ts';
import {
  OpenAiCompatibleClient,
  validateLlmConfig,
  type StreamSession,
  type StreamCallbacks,
} from '../../infra/llm/client.ts';
import { handleStreamPorts as rpcHandleStreamPorts } from '../../infra/messaging/rpc.ts';
import type { StreamPortHandler } from '../../infra/messaging/rpc.ts';
import type { LlmConfig } from '../../infra/messaging/contracts.ts';
import { TokenCounter } from '../../infra/llm/token-counter.ts';
import { RecommendationPipeline } from '../../infra/recommendation/pipeline.ts';
import { CandidateGenerator } from '../../infra/recommendation/candidate-gen.ts';
import { RecommendationScorer } from '../../infra/recommendation/scorer.ts';
import { RecommendationFilter } from '../../infra/recommendation/filter.ts';
import { ExtractionPlanGenerator } from '../../infra/extraction/plan-generator.ts';
import { createLocalEmbedder } from '../../infra/embedding/local-embedder.ts';
import { createVectorStore } from '../../infra/vector-store/vector-store.ts';
import { createPreferenceBatchProcessor, type EngagementEvent } from '../../infra/recommendation/preference-batch-processor.ts';
import { TonePreferenceTracker } from '../../infra/tone/tone-preference-tracker.ts';
import { createToneProfileStorage } from '../../infra/tone/tone-profile-storage.ts';
import type { ToneProfile } from '../../infra/tone/types.ts';

type Period = 'today' | 'week' | 'month' | 'all';

type MessageRegistrar = <K extends keyof ProtocolMap>(
  message: K,
  handler: (
    payload: { data: Parameters<ProtocolMap[K]>[0] },
  ) => Promise<ReturnType<ProtocolMap[K]>>,
) => void;

const log = createLogger('bg:handlers');
const streamLog = createLogger('bg:stream');
const activeStreams = new Map<string, StreamSession>();

function createJobId(prefix: string): string {
  const random = crypto.randomUUID();
  return `${prefix}-${random}`;
}

function serializeMessages(messages: CompletionRequest['messages']): string {
  return messages
    .map((message) => `${message.role}: ${message.content}`)
    .join('\n');
}

function toPeriodThreshold(period: Period, now: number): number {
  switch (period) {
    case 'today':
      return now - 24 * 60 * 60 * 1000;
    case 'week':
      return now - 7 * 24 * 60 * 60 * 1000;
    case 'month':
      return now - 30 * 24 * 60 * 60 * 1000;
    case 'all':
      return Number.NEGATIVE_INFINITY;
  }
}

type BackendTrialActivateResponse = {
  license_token: string;
  tier: string;
  trial: boolean;
  expires_at?: string;
};

type BackendLicenseValidateResponse = {
  valid: boolean;
  tier: string;
  trial: boolean;
  features_enabled: string[];
  expires_at?: string;
};

type BackendCheckoutResponse = {
  checkout_url: string;
};

type BackendBillingPortalResponse = {
  portal_url: string;
};

function createFreeStatus(): SubscriptionStatus {
  const now = Date.now();
  return {
    tier: 'free',
    trial: false,
    expiresAt: '',
    featuresEnabled: [...FREE_FEATURES],
    lastValidated: now,
    cachedAt: now,
  };
}

function mapBackendToSubscriptionStatus(backendResponse: {
  tier: string;
  trial: boolean;
  features_enabled: string[];
  expires_at?: string;
}): SubscriptionStatus {
  return {
    tier: backendResponse.tier as SubscriptionTier,
    trial: backendResponse.trial,
    expiresAt: backendResponse.expires_at ?? '',
    featuresEnabled: backendResponse.features_enabled,
    lastValidated: Date.now(),
    cachedAt: Date.now(),
  };
}

async function refreshLicenseFromBackend(
  cachedStatus: SubscriptionStatus,
  backend: string,
): Promise<{ status: SubscriptionStatus; success: boolean }> {
  const token = await getLicenseToken();
  if (!token) {
    return { status: cachedStatus, success: false };
  }

  try {
    const response = await withRetry(() => fetch(`${backend}/api/v1/license/validate`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }));

    if (response.status === 401) {
      const freeStatus = createFreeStatus();
      await setLicenseToken('');
      await setSubscriptionStatus(freeStatus);
      return { status: freeStatus, success: true };
    }

    if (!response.ok) {
      return { status: cachedStatus, success: false };
    }

    const payload = await response.json() as BackendLicenseValidateResponse;
    if (!payload.valid) {
      const freeStatus = createFreeStatus();
      await setLicenseToken('');
      await setSubscriptionStatus(freeStatus);
      return { status: freeStatus, success: true };
    }
    const normalized = mapBackendToSubscriptionStatus(payload);
    await setSubscriptionStatus(normalized);
    return { status: normalized, success: true };
  } catch (e) {
    log.error('backend license refresh failed', e);
    return { status: cachedStatus, success: false };
  }
}

function computeCosineSimilarity(a: Record<string, number>, b: Record<string, number>): number {
  const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (const key of allKeys) {
    const va = a[key] ?? 0;
    const vb = b[key] ?? 0;
    dotProduct += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dotProduct / denom;
}

async function runRecommendations(
  context: BrowsingContext,
  scoreTopicsFn: (topics: string[]) => Promise<number>,
  tonePreferenceTracker: TonePreferenceTracker,
): Promise<RecommendedPage[]> {
  const candidateGen = new CandidateGenerator({
    getRecentHistory: () => queryRecentHistory(7),
    scoreTopics: scoreTopicsFn,
    getTrendingContent,
  });

  const userEmotionPrefs = tonePreferenceTracker.getEmotionScores(Date.now());

  const scorer = new RecommendationScorer({
    scoreTopics: scoreTopicsFn,
    computeToneScore: async (candidate) => {
      if (!candidate.emotions || Object.keys(candidate.emotions).length === 0) return 0;
      if (Object.keys(userEmotionPrefs).length === 0) return 0;
      return computeCosineSimilarity(candidate.emotions, userEmotionPrefs);
    },
    checkpoint: async (batchIndex, scored, version) => {
      await setScorerCheckpoint({ batchIndex, scored, version });
    },
    getCheckpoint: async () => getScorerCheckpoint(),
  });

  const filter = new RecommendationFilter({
    getWhitelistedDomains,
    getFeedbackScores,
  });

  const pipeline = new RecommendationPipeline({
    candidateGen,
    scorer,
    filter,
    saveCheckpoint: async (stage, data) => {
      await setRecommendationCheckpoint({ stage, data });
    },
    loadCheckpoint: async () => getRecommendationCheckpoint(),
  });

  const scored = await pipeline.run();
  return scored.map((candidate) => ({
    url: candidate.url,
    title: candidate.title,
    summary: '',
    score: candidate.totalScore,
    source: candidate.source,
  }));
}

export interface BackgroundHandlerDeps {
  onMessage: MessageRegistrar;
  getLlmConfig: typeof getLlmConfig;
  requestCompletion: (request: CompletionRequest) => Promise<string>;
  streamCompletion: (request: CompletionRequest) => StreamSession;
  countTokens: (text: string) => number;
  saveTokenUsage: (usage: TokenUsage) => Promise<void>;
  getTokenUsageRecords: () => Promise<TokenUsage[]>;
  reportSignal: (signal: UserSignal) => Promise<void>;
  getRecommendations: (context: BrowsingContext) => Promise<RecommendedPage[]>;
  getExtractionPlanByDomain: (domain: string) => Promise<ExtractionPlan | null>;
  generateExtractionPlan: (domain: string, html: string) => Promise<ExtractionPlan>;
  cacheExtractionPlan: (domain: string, plan: ExtractionPlan) => Promise<void>;
  getTopicPreferences: () => Promise<Record<string, number>>;
  scoreTopics: (topics: string[]) => Promise<number>;
  bufferEngagementEvent: (event: { type: 'positive' | 'negative'; topics: string[]; url: string; timestamp: number; emotions?: Record<string, number> }) => Promise<void>;
  embedTexts: (texts: string[]) => Promise<number[][]>;
  fetchPageViaTab: (url: string) => Promise<{ content: string } | null>;
  classifyTone: (text: string) => Promise<Record<string, number>>;
  loadToneProfile: () => Promise<ToneProfile | null>;
  saveToneProfile: (profile: ToneProfile) => Promise<void>;
}

const ENGAGEMENT_BUFFER_KEY = 'engagement_event_buffer';
const CUSUM_STATE_KEY = 'cusum_detector_state';
const FETCH_TAB_TIMEOUT_MS = 10_000;

export interface BackgroundHandlerDepsResult {
  deps: BackgroundHandlerDeps;
  processEngagementBatch: () => Promise<void>;
}

export function createBackgroundHandlerDeps(): BackgroundHandlerDepsResult {
  const tonePreferenceTracker = new TonePreferenceTracker();
  const toneTrackerDeps = {
    get: dbGet as (storeName: 'emotionPreferences', key: string) => Promise<unknown | undefined>,
    put: dbPut as (storeName: 'emotionPreferences', record: unknown) => Promise<unknown>,
  };
  void tonePreferenceTracker.load(toneTrackerDeps);

  const embedder = createLocalEmbedder({
    loadModel: async () => {
      const { pipeline } = await import('@xenova/transformers');
      const model = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
      return (texts: string[], options?: { pooling: string; normalize: boolean }) =>
        model(texts, options ?? { pooling: 'mean', normalize: true });
    },
  });

  const vectorStore = createVectorStore({
    loadAll: async () => {
      const records = await getAllVectorEntries();
      return records.map((r) => ({
        id: r.id,
        embedding: r.embedding,
        metadata: r.metadata,
      }));
    },
    save: async (entry) => {
      await putVectorEntry({
        id: entry.id,
        embedding: entry.embedding,
        metadata: entry.metadata,
      });
    },
    remove: deleteVectorEntry,
    clearAll: clearVectorEntries,
  });

  const batchProcessor = createPreferenceBatchProcessor({
    embedTexts: (texts) => embedder.embed(texts),
    insertVectorEntry: (label, weight, embedding) => vectorStore.insert(label, weight, embedding),
    getBufferedEvents: async () => {
      const result = await chrome.storage.local.get(ENGAGEMENT_BUFFER_KEY);
      return (result[ENGAGEMENT_BUFFER_KEY] as EngagementEvent[] | undefined) ?? [];
    },
    clearBuffer: async () => {
      await chrome.storage.local.remove(ENGAGEMENT_BUFFER_KEY);
    },
    persistBuffer: async (events) => {
      await chrome.storage.local.set({ [ENGAGEMENT_BUFFER_KEY]: events });
    },
    getCusumState: async () => {
      const result = await chrome.storage.local.get(CUSUM_STATE_KEY);
      return result[CUSUM_STATE_KEY] as { gPlus: number; gMinus: number } | undefined;
    },
    persistCusumState: async (state) => {
      await chrome.storage.local.set({ [CUSUM_STATE_KEY]: state });
    },
  });

  return {
    deps: {
    onMessage: rpcOnMessage,
    getLlmConfig,
    requestCompletion: async (request) => {
      const config = await getLlmConfig();
      const client = new OpenAiCompatibleClient(config);
      return client.requestCompletion(request);
    },
    streamCompletion: (request) => {
      const session: StreamSession = {
        cancel: () => {},
        done: Promise.resolve(),
      };

      void (async () => {
        const config = await getLlmConfig();
        const client = new OpenAiCompatibleClient(config);
        const stream = client.streamCompletion(request);
        session.cancel = stream.cancel;
        session.done = stream.done;
      })();

      return session;
    },
    countTokens: (text) => new TokenCounter().countTokens(text),
    saveTokenUsage: appendTokenUsageRecord,
    getTokenUsageRecords,
    reportSignal: appendUserSignal,
    getRecommendations: (context) => runRecommendations(context, async (topics) => {
      if (topics.length === 0) return 0;
      const embeddings = await embedder.embed(topics);
      let total = 0;
      for (const embedding of embeddings) {
        total += await vectorStore.score(embedding);
      }
      return total;
    }, tonePreferenceTracker),
    getExtractionPlanByDomain: getCachedExtractionPlan,
    generateExtractionPlan: async (domain, html) => {
      const config = await getLlmConfig();
      const client = new OpenAiCompatibleClient(config);
      const generator = new ExtractionPlanGenerator({
        llmCall: (prompt) => client.requestCompletion({
          featureId: 'content-filter',
          stream: false,
          messages: [{ role: 'user', content: prompt }],
        }),
        cacheGet: async (targetDomain) => {
          const cached = await getCachedExtractionPlan(targetDomain);
          return cached ?? undefined;
        },
        cachePut: setCachedExtractionPlan,
      });
      return generator.generate(domain, html);
    },
    cacheExtractionPlan: setCachedExtractionPlan,
    getTopicPreferences: async () => {
      const entries = await vectorStore.getAll();
      const profile: Record<string, number> = {};
      for (const entry of entries) {
        profile[entry.metadata.label] = entry.metadata.weight;
      }
      return profile;
    },
    scoreTopics: async (topics) => {
      if (topics.length === 0) return 0;
      const embeddings = await embedder.embed(topics);
      let total = 0;
      for (const embedding of embeddings) {
        total += await vectorStore.score(embedding);
      }
      return total;
    },
    bufferEngagementEvent: async (event) => {
      await batchProcessor.buffer(event);
      if (event.emotions && Object.keys(event.emotions).length > 0) {
        tonePreferenceTracker.record({
          type: event.type,
          emotions: event.emotions,
          timestamp: event.timestamp,
        });
        void tonePreferenceTracker.save(toneTrackerDeps);
      }
    },
    embedTexts: (texts) => embedder.embed(texts),
    classifyTone: async (text) => {
      const response = await chrome.runtime.sendMessage({
        type: 'offscreen:classifyTone',
        data: { text },
      });
      return (response as { result: Record<string, number> }).result;
    },
    loadToneProfile: async () => {
      const toneProfileStorage = createToneProfileStorage(toneTrackerDeps);
      const profile = await toneProfileStorage.load();
      return profile ?? null;
    },
    saveToneProfile: async (profile) => {
      const toneProfileStorage = createToneProfileStorage(toneTrackerDeps);
      await toneProfileStorage.save(profile);
    },
    fetchPageViaTab: async (url) => {
      const trimmed = url?.trim();
      if (!trimmed || (!trimmed.startsWith('http://') && !trimmed.startsWith('https://'))) {
        return null;
      }
      let tabId: number | undefined;
      try {
        const tab = await chrome.tabs.create({ url: trimmed, active: false });
        tabId = tab.id;
        if (!tabId) return null;
        await new Promise(resolve => setTimeout(resolve, FETCH_TAB_TIMEOUT_MS));
        const results = await chrome.scripting.executeScript({
          target: { tabId },
          func: () => document.body?.innerText ?? '',
        });
        const text = results?.[0]?.result as string | undefined;
        if (!text) return null;
        return { content: text.slice(0, 8000) };
      } catch {
        return null;
      } finally {
        if (tabId) {
          try { await chrome.tabs.remove(tabId); } catch {}
        }
      }
    },
    },
    processEngagementBatch: () => batchProcessor.process(),
  };
}

export function registerMessageHandlers(
  deps: BackgroundHandlerDeps,
): void {
  const register = deps.onMessage;

  register('isDomainWhitelisted', async ({ data }) => {
    return isDomainWhitelisted(data.domain);
  });

  register('toggleDomain', async ({ data }) => {
    return toggleDomain(data.domain);
  });

  register('getWhitelistedDomains', async () => {
    return getWhitelistedDomains();
  });

  register('getFilterMode', async () => {
    return getFilterMode();
  });

  register('setFilterMode', async ({ data }) => {
    await setFilterMode(data.mode);
  });

  register('muteDomain', async ({ data }) => {
    await muteDomain(data.domain, data.durationMs);
  });

  register('isDomainMuted', async ({ data }) => {
    return isDomainMuted(data.domain);
  });

  register('getFeatureToggles', async () => {
    return getFeatureToggles();
  });

  register('toggleFeature', async ({ data }) => {
    await toggleFeature(data.featureId, data.enabled);
  });

  register('getSubscriptionStatus', async () => {
    try {
      const cachedStatus = await getSubscriptionStatus();
      const cacheValid = isLicenseCacheValid(cachedStatus);

      if (cacheValid && !shouldRefreshLicense(cachedStatus)) {
        return cachedStatus;
      }

      const backend = await getBackendUrl();
      if (!backend) {
        return cacheValid ? cachedStatus : DEFAULT_SUBSCRIPTION_STATUS;
      }

      const { status, success } = await refreshLicenseFromBackend(cachedStatus, backend);
      if (success) {
        return status;
      }

      if (isLicenseCacheValid(cachedStatus)) {
        return cachedStatus;
      }

      return DEFAULT_SUBSCRIPTION_STATUS;
    } catch (e) {
      log.error('getSubscriptionStatus failed', e);
      return DEFAULT_SUBSCRIPTION_STATUS;
    }
  });

  register('activateTrial', async ({ data }) => {
    try {
      const backend = await getBackendUrl();
      if (!backend) {
        return {
          licenseToken: await getLicenseToken(),
          status: await getSubscriptionStatus(),
        };
      }

      const response = await fetch(`${backend}/api/v1/trial/activate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          extension_id: chrome.runtime.id,
          fingerprint: data.fingerprint,
        }),
      });

      if (!response.ok) {
        return {
          licenseToken: await getLicenseToken(),
          status: await getSubscriptionStatus(),
        };
      }

      const payload = await response.json() as BackendTrialActivateResponse;
      const normalizedTier: SubscriptionTier = payload.tier === 'premium' || payload.tier === 'trial'
        ? payload.tier
        : 'free';
      const now = Date.now();
      const status: SubscriptionStatus = {
        tier: normalizedTier,
        trial: payload.trial,
        expiresAt: payload.expires_at ?? '',
        featuresEnabled: normalizedTier === 'free' ? [...FREE_FEATURES] : [...ALL_FEATURES],
        lastValidated: now,
        cachedAt: now,
      };
      await setLicenseToken(payload.license_token);
      await setSubscriptionStatus(status);

      const existingActivation = await getTrialActivatedAt();
      await setTrialActivatedAt(existingActivation ?? now);

      return {
        licenseToken: payload.license_token,
        status,
      };
    } catch (e) {
      log.error('activateTrial failed', e);
      return {
        licenseToken: await getLicenseToken(),
        status: await getSubscriptionStatus(),
      };
    }
  });

  register('refreshLicense', async () => {
    const cachedStatus = await getSubscriptionStatus();
    try {
      const backend = await getBackendUrl();
      if (!backend) {
        return cachedStatus;
      }

      const { status } = await refreshLicenseFromBackend(cachedStatus, backend);
      return status;
    } catch (e) {
      log.error('refreshLicense failed', e);
      return cachedStatus;
    }
  });

  register('getCheckoutUrl', async ({ data }) => {
    try {
      const backend = await getBackendUrl();
      const token = await getLicenseToken();
      if (!backend) {
        return { checkoutUrl: '' };
      }

      const response = await withRetry(() => fetch(`${backend}/api/v1/checkout/create`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          extension_id: chrome.runtime.id,
          plan: data.plan,
          email: data.email,
        }),
      }));

      if (!response.ok) {
        return { checkoutUrl: '' };
      }

       const payload = await response.json() as BackendCheckoutResponse;
       return { checkoutUrl: payload.checkout_url };
     } catch (e) {
       log.error('getCheckoutUrl failed', e);
       return { checkoutUrl: '' };
     }
   });

  register('getBillingPortalUrl', async () => {
    try {
      const backend = await getBackendUrl();
      const token = await getLicenseToken();
      if (!backend) {
        return { portalUrl: '' };
      }

      const response = await withRetry(() => fetch(`${backend}/api/v1/billing-portal`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }));

      if (!response.ok) {
        return { portalUrl: '' };
      }

       const payload = await response.json() as BackendBillingPortalResponse;
       return { portalUrl: payload.portal_url };
     } catch (e) {
       log.error('getBillingPortalUrl failed', e);
       return { portalUrl: '' };
     }
   });

  register('getSettings', async () => {
    const llm = await getLlmConfig();
    const color = await getBreathingLightColor();
    const enabled = await isBreathingLightEnabled();
    const yellowBadges = await isShowYellowBadges();
    return { llm, breathingLightColor: color, breathingLightEnabled: enabled, showYellowBadges: yellowBadges };
  });

  register('updateSettings', async ({ data }) => {
    if (data.llm) await setLlmConfig(data.llm);
    if (data.breathingLightColor !== undefined) {
      await setBreathingLightColor(data.breathingLightColor);
    }
    if (data.breathingLightEnabled !== undefined) {
      await setBreathingLightEnabled(data.breathingLightEnabled);
    }
    if (data.showYellowBadges !== undefined) {
      await setShowYellowBadges(data.showYellowBadges);
    }
  });

  register('requestCompletion', async ({ data }) => {
    if (data.stream) {
      const jobId = createJobId('stream');
      const session = deps.streamCompletion(data);
      activeStreams.set(jobId, session);
      void measureAsync('llm:stream', () => session.done, { featureId: data.featureId }).finally(() => {
        activeStreams.delete(jobId);
      });
      return jobId;
    }

    const start = performance.now();
    let retryCount = 0;
    let completionError: string | undefined;
    let output: string | undefined;

    try {
      output = await measureAsync('llm:completion', () =>
        withRetry(() => {
          retryCount++;
          return deps.requestCompletion(data);
        }),
        { featureId: data.featureId },
      );
      retryCount = Math.max(0, retryCount - 1);
    } catch (error) {
      retryCount = Math.max(0, retryCount - 1);
      completionError = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      const durationMs = Math.round(performance.now() - start);
      const config = await deps.getLlmConfig();
      const truncateMsg = (msg: { role: string; content: string }) => ({
        role: msg.role,
        content: msg.content.length > 200 ? msg.content.slice(0, 200) + '...' : msg.content,
      });
      const rawResponse = output ?? '';
      const historyEntry: LlmHistoryEntry = {
        featureId: data.featureId,
        model: config.model,
        messages: data.messages.map(truncateMsg),
        response: rawResponse.length > 500 ? rawResponse.slice(0, 500) + '...' : rawResponse,
        inputTokens: deps.countTokens(serializeMessages(data.messages)),
        outputTokens: deps.countTokens(output ?? ''),
        durationMs,
        timestamp: Date.now(),
        retryCount,
        ...(completionError ? { error: completionError } : {}),
      };
      void appendLlmHistoryEntry(historyEntry);
    }

    const inputText = serializeMessages(data.messages);
    const usage: TokenUsage = {
      featureId: data.featureId,
      inputTokens: deps.countTokens(inputText),
      outputTokens: deps.countTokens(output),
      timestamp: Date.now(),
    };
    await deps.saveTokenUsage(usage);
    return output;
  });

  register('cancelCompletion', async ({ data }) => {
    const session = activeStreams.get(data.jobId);
    if (session) {
      session.cancel();
      activeStreams.delete(data.jobId);
    }
  });

  register('reportSignal', async ({ data }) => {
    await deps.reportSignal(data);
  });

  register('getRecommendations', async ({ data }) => {
    return measureAsync('recommendation:pipeline', () => deps.getRecommendations(data));
  });

  register('getExtractionPlan', async ({ data }) => {
    return deps.getExtractionPlanByDomain(data.domain);
  });

  register('generateExtractionPlan', async ({ data }) => {
    const jobId = createJobId('extraction-plan');
    const plan = await deps.generateExtractionPlan(data.domain, data.html);
    await deps.cacheExtractionPlan(data.domain, plan);
    return jobId;
  });

  register('cacheExtractionPlan', async ({ data }) => {
    await deps.cacheExtractionPlan(data.domain, data.plan);
  });

  register('openBackgroundTab', async ({ data }) => {
    const url = data.url?.trim();
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
      return;
    }
    await chrome.tabs.create({ url, active: false });
  });

  register('openSettings', async () => {
    const settingsUrl = chrome.runtime.getURL('/settings.html');
    const existing = await chrome.tabs.query({ url: settingsUrl });
    if (existing[0]?.id) {
      await chrome.tabs.update(existing[0].id, { active: true });
    } else {
      await chrome.tabs.create({ url: settingsUrl, active: false });
    }
  });

  register('getTokenUsage', async ({ data }) => {
    const usage = await deps.getTokenUsageRecords();
    const threshold = toPeriodThreshold(data.period, Date.now());
    return usage.filter((record) => record.timestamp >= threshold);
  });

  register('getDebugState', async () => {
    const toggles = await getFeatureToggles();
    const status = await getSubscriptionStatus();
    const config = await getLlmConfig();
    const mode = await getFilterMode();
    const domains = await getWhitelistedDomains();

    const features: Record<string, { enabled: boolean; gated: boolean }> = {};
    for (const featureId of ALL_FEATURES) {
      const enabled = toggles[featureId as keyof typeof toggles] ?? false;
      const gated = (PREMIUM_FEATURES as readonly string[]).includes(featureId) && status.tier === 'free';
      features[featureId] = { enabled, gated };
    }

    return {
      features,
      llmConfigured: validateLlmConfig(config),
      filterMode: mode,
      domainCount: domains.length,
      subscriptionTier: status.tier,
    };
  });

  register('getLlmHistory', async ({ data }) => {
    const entries = await getLlmHistory();
    const sorted = [...entries].reverse();
    if (data.limit !== undefined && data.limit > 0) {
      return sorted.slice(0, data.limit);
    }
    return sorted;
  });

  register('getPerformanceMetrics', async ({ data }) => {
    const entries = await getPerformanceMetrics();
    const sorted = [...entries].reverse();
    if (data.limit !== undefined && data.limit > 0) {
      return sorted.slice(0, data.limit);
    }
    return sorted;
  });

  register('getDebugLogs', async () => {
    return debugLogs.getValue();
  });

  register('openDebugPanel', async () => {
    const debugPanelUrl = chrome.runtime.getURL('/debug-panel.html');
    const existing = await chrome.tabs.query({ url: debugPanelUrl });
    if (existing[0]?.id) {
      await chrome.tabs.update(existing[0].id, { active: true });
    } else {
      await chrome.tabs.create({ url: debugPanelUrl, active: false });
    }
  });

  register('getSyncStatus', async () => {
    const meta = await syncMetadata.getValue();
    return {
      state: meta.lastSyncStatus === 'never' ? 'idle' : meta.lastSyncStatus,
      lastSyncAt: meta.lastSyncTimestamp || null,
      lastError: meta.lastSyncError,
      pendingChanges: meta.pendingChanges,
    };
  });

  register('triggerSync', async () => {
    const status = await getSubscriptionStatus();
    if (status.tier === 'free') {
      log.info('sync skipped: free tier');
      return;
    }
    await executeSyncCycle(log);
  });

  register('getSyncMetadata', async () => {
    return syncMetadata.getValue();
  });

  register('exportData', async () => {
    return exportAllDataAsJson();
  });

  register('importData', async ({ data }) => {
    const parsed = JSON.parse(data.json) as ExportedDataType;
    const result = await importDataFn(parsed, data.stores as StoreName[]);
    return result;
  });

  register('deleteAllData', async ({ data }) => {
    const remoteDelete = data.includeCloud
      ? async () => { await deleteRemoteData(); }
      : undefined;
    await deleteAllDataFn(data.includeCloud, remoteDelete);
    return { deleted: true };
  });

  register('getStorageStats', async () => {
    return getStorageStatsFn();
  });

  register('getTopicPreferences', async () => {
    return deps.getTopicPreferences();
  });

  register('scoreTopics', async ({ data }) => {
    return deps.scoreTopics(data.topics);
  });

  register('bufferEngagementEvent', async ({ data }) => {
    await deps.bufferEngagementEvent({
      type: data.type,
      topics: data.topics,
      url: data.url,
      timestamp: Date.now(),
      emotions: data.emotions,
    });
  });

  register('embedTexts', async ({ data }) => {
    return deps.embedTexts(data.texts);
  });

  register('fetchPageViaTab', async ({ data }) => {
    return deps.fetchPageViaTab(data.url);
  });

  register('classifyTone', async ({ data }) => {
    return deps.classifyTone(data.text);
  });

  register('loadToneProfile', async () => {
    return deps.loadToneProfile();
  });

  register('saveToneProfile', async ({ data }) => {
    await deps.saveToneProfile(data.profile);
  });
}

// ── Stream Port Handler ──────────────────────────────────────────────

export interface StreamableClient {
  streamCompletion(request: CompletionRequest, callbacks?: StreamCallbacks): StreamSession;
}

export interface StreamHandlerDeps {
  getLlmConfig: () => Promise<LlmConfig>;
  handleStreamPorts: (portName: string, handler: StreamPortHandler) => void;
  createClient?: (config: LlmConfig) => StreamableClient;
  queryActiveTabs?: () => Promise<Array<{ id?: number; url?: string }>>;
  executeScript?: (tabId: number) => Promise<{ title: string; text: string } | null>;
  getExtractionPlanByDomain?: (domain: string) => Promise<ExtractionPlan | null>;
}

export function createStreamHandlerDeps(): StreamHandlerDeps {
  return {
    getLlmConfig,
    handleStreamPorts: rpcHandleStreamPorts,
    getExtractionPlanByDomain: getCachedExtractionPlan,
  };
}

export function registerStreamHandler(deps: StreamHandlerDeps): void {
  deps.handleStreamPorts('browser-agent-stream', (port, message) => {
    void handleStreamRequest(deps, port, message);
  });
}

const PAGE_CONTENT_LIMIT = 8000;

export function buildPlanContextMessage(plan: ExtractionPlan): { role: 'system'; content: string } {
  const planJson = JSON.stringify(plan, null, 2);
  return {
    role: 'system' as const,
    content: `The current domain has an ExtractionPlan for content extraction:\n\n${planJson}\n\nIf the user asks to modify the extraction plan, respond with the updated plan as a JSON code block tagged \`extraction-plan\`. Include only the changed fields merged with the existing plan. Example:\n\n\`\`\`extraction-plan\n{ "primaryLinkSelector": ".new-selector > a" }\n\`\`\``,
  };
}

export function buildPageContextMessage(pageInfo: { url: string; title: string; content: string }): { role: 'system'; content: string } {
  let content = pageInfo.content;
  let truncated = false;
  if (content.length > PAGE_CONTENT_LIMIT) {
    content = content.slice(0, PAGE_CONTENT_LIMIT);
    truncated = true;
  }
  const text = `You are a helpful browser assistant. The user is currently viewing this webpage:\n\nURL: ${pageInfo.url}\nTitle: ${pageInfo.title}\n\nPage Content:\n${content}${truncated ? '\n\n[Content truncated at 8,000 characters]' : ''}`;
  return { role: 'system' as const, content: text };
}

export async function fetchPageContent(
  deps: Pick<StreamHandlerDeps, 'queryActiveTabs' | 'executeScript'>
): Promise<{ url: string; title: string; content: string } | null> {
  try {
    const queryTabs = deps.queryActiveTabs ?? (() => chrome.tabs.query({ active: true, currentWindow: true }));
    const tabs = await queryTabs();
    const tab = tabs[0];
    if (!tab?.id || !tab.url) return null;

    const execScript = deps.executeScript ?? (async (tabId: number) => {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => ({ title: document.title, text: document.body?.innerText ?? '' }),
      });
      return results?.[0]?.result ?? null;
    });

     const result = await execScript(tab.id);
     if (!result) return null;

     return { url: tab.url, title: result.title, content: result.text };
   } catch (e) {
     log.error('failed to fetch page content', e);
     return null;
   }
 }

async function handleStreamRequest(
  deps: StreamHandlerDeps,
  port: { postMessage: (msg: unknown) => void; onDisconnect: { addListener: (fn: () => void) => void } },
  message: unknown,
): Promise<void> {
  try {
    const msg = message as { messages: CompletionRequest['messages']; featureId: CompletionRequest['featureId'] };
    streamLog.info('stream request received', { featureId: msg.featureId });

    const config = await deps.getLlmConfig();

    if (!validateLlmConfig(config)) {
      streamLog.warn('LLM not configured, rejecting stream request');
      port.postMessage({ type: 'error', data: 'LLM not configured. Please set your API key, URL, and model in Settings.' });
      port.postMessage({ type: 'done' });
      return;
    }

    const client = deps.createClient?.(config) ?? new OpenAiCompatibleClient(config);

    const pageContent = await fetchPageContent(deps);
    if (pageContent) {
      streamLog.debug('page context attached', { url: pageContent.url, contentLength: pageContent.content.length });
    }

    let planContext: { role: 'system'; content: string } | null = null;
    if (pageContent?.url && deps.getExtractionPlanByDomain) {
      try {
        const pageDomain = new URL(pageContent.url).hostname;
        const plan = await deps.getExtractionPlanByDomain(pageDomain);
        if (plan) {
          planContext = buildPlanContextMessage(plan);
        }
      } catch {
        streamLog.debug('plan context resolution skipped');
      }
    }

    const systemMessages: CompletionRequest['messages'] = [];
    if (pageContent) systemMessages.push(buildPageContextMessage(pageContent));
    if (planContext) systemMessages.push(planContext);
    const messagesWithContext = [...systemMessages, ...msg.messages];

    const request: CompletionRequest = {
      messages: messagesWithContext,
      featureId: msg.featureId,
      stream: true,
    };

    const callbacks: StreamCallbacks = {
      onChunk: (chunk: string) => {
        port.postMessage({ type: 'chunk', data: chunk });
      },
      onDone: () => {
        port.postMessage({ type: 'done' });
      },
      onError: (error: Error) => {
        port.postMessage({ type: 'error', data: error.message });
      },
    };

    const session = client.streamCompletion(request, callbacks);

    port.onDisconnect.addListener(() => {
      streamLog.info('stream port disconnected, cancelling session');
      session.cancel();
    });
  } catch (error: unknown) {
    streamLog.error('stream handler failed', error);
    const errMsg = error instanceof Error ? error.message : 'Stream failed';
    port.postMessage({ type: 'error', data: errMsg });
    port.postMessage({ type: 'done' });
  }
}
