import { onMessage as rpcOnMessage } from '../../infra/messaging/rpc.ts';
import type {
  BrowsingContext,
  CompletionRequest,
  ExtractionPlan,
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
  getTokenUsageRecords,
  appendTokenUsageRecord,
  getCachedExtractionPlan,
  setCachedExtractionPlan,
  appendUserSignal,
  getRecentHistory,
  getUserEmbedding,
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
} from '../../infra/storage/state-store.ts';
import {
  isLicenseCacheValid,
  shouldRefreshLicense,
} from '../../infra/subscription/license.ts';
import { DEFAULT_SUBSCRIPTION_STATUS } from '../../infra/subscription/storage.ts';
import { FREE_FEATURES, ALL_FEATURES } from '../../infra/subscription/constants.ts';
import type { SubscriptionStatus, SubscriptionTier } from '../../infra/subscription/types.ts';
import {
  OpenAiCompatibleClient,
  type StreamSession,
} from '../../infra/llm/client.ts';
import { TokenCounter } from '../../infra/llm/token-counter.ts';
import { RecommendationPipeline } from '../../infra/recommendation/pipeline.ts';
import { CandidateGenerator } from '../../infra/recommendation/candidate-gen.ts';
import { RecommendationScorer } from '../../infra/recommendation/scorer.ts';
import { RecommendationFilter } from '../../infra/recommendation/filter.ts';
import { ExtractionPlanGenerator } from '../../infra/extraction/plan-generator.ts';

type Period = 'today' | 'week' | 'month' | 'all';

type MessageRegistrar = <K extends keyof ProtocolMap>(
  message: K,
  handler: (
    payload: { data: Parameters<ProtocolMap[K]>[0] },
  ) => Promise<ReturnType<ProtocolMap[K]>>,
) => void;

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
    const response = await fetch(`${backend}/api/v1/license/validate`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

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
  } catch {
    return { status: cachedStatus, success: false };
  }
}

async function scoreCandidatesWithLlm(
  client: OpenAiCompatibleClient,
  context: BrowsingContext,
  candidates: Array<{ title: string; url: string; topics: string[] }>,
): Promise<number[]> {
  const results: number[] = [];

  for (const candidate of candidates) {
    const prompt = [
      'Score the relevance for this browsing context from 0.0 to 1.0.',
      `Context title: ${context.title}`,
      `Context topics: ${context.topics.join(', ')}`,
      `Candidate title: ${candidate.title}`,
      `Candidate topics: ${candidate.topics.join(', ')}`,
      `Candidate url: ${candidate.url}`,
      'Respond with only a number.',
    ].join('\n');

    try {
      const rawScore = await client.requestCompletion({
        featureId: 'discovery-feed',
        stream: false,
        messages: [{ role: 'user', content: prompt }],
      });
      const parsed = Number.parseFloat(rawScore.trim());
      if (Number.isFinite(parsed)) {
        results.push(Math.max(0, Math.min(1, parsed)));
      } else {
        results.push(0.5);
      }
    } catch {
      results.push(0.5);
    }
  }

  return results;
}

async function runRecommendations(context: BrowsingContext): Promise<RecommendedPage[]> {
  const config = await getLlmConfig();
  const client = new OpenAiCompatibleClient(config);

  const candidateGen = new CandidateGenerator({
    getRecentHistory,
    getUserEmbedding,
    getTrendingContent,
  });

  const scorer = new RecommendationScorer({
    getUserEmbedding: async () => {
      const embedding = await getUserEmbedding();
      if (embedding) {
        return embedding;
      }
      const fallback: Record<string, number> = {};
      for (const topic of context.topics) {
        fallback[topic] = 1;
      }
      return fallback;
    },
    batchLlmScore: async (candidates) =>
      scoreCandidatesWithLlm(client, context, candidates),
    checkpoint: async (batchIndex, scored) => {
      await setScorerCheckpoint({ batchIndex, scored });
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
}

export function createBackgroundHandlerDeps(): BackgroundHandlerDeps {
  return {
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
    getRecommendations: runRecommendations,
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
  };
}

export function registerMessageHandlers(
  deps: BackgroundHandlerDeps = createBackgroundHandlerDeps(),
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
    } catch {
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
    } catch {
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
    } catch {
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

      const response = await fetch(`${backend}/api/v1/checkout/create`, {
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
      });

      if (!response.ok) {
        return { checkoutUrl: '' };
      }

      const payload = await response.json() as BackendCheckoutResponse;
      return { checkoutUrl: payload.checkout_url };
    } catch {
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

      const response = await fetch(`${backend}/api/v1/billing-portal`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        return { portalUrl: '' };
      }

      const payload = await response.json() as BackendBillingPortalResponse;
      return { portalUrl: payload.portal_url };
    } catch {
      return { portalUrl: '' };
    }
  });

  register('getSettings', async () => {
    const llm = await getLlmConfig();
    const color = await getBreathingLightColor();
    const enabled = await isBreathingLightEnabled();
    return { llm, breathingLightColor: color, breathingLightEnabled: enabled };
  });

  register('updateSettings', async ({ data }) => {
    if (data.llm) await setLlmConfig(data.llm);
    if (data.breathingLightColor !== undefined) {
      await setBreathingLightColor(data.breathingLightColor);
    }
    if (data.breathingLightEnabled !== undefined) {
      await setBreathingLightEnabled(data.breathingLightEnabled);
    }
  });

  register('requestCompletion', async ({ data }) => {
    if (data.stream) {
      const jobId = createJobId('stream');
      const session = deps.streamCompletion(data);
      activeStreams.set(jobId, session);
      void session.done.finally(() => {
        activeStreams.delete(jobId);
      });
      return jobId;
    }

    const output = await deps.requestCompletion(data);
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
    return deps.getRecommendations(data);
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
}
