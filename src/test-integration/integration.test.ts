import '../test-utils/setup.ts';
import { describe, it, expect, beforeEach, afterEach, mock } from 'bun:test';
import { parseHTML } from 'linkedom';
import type { LlmConfig } from '../infra/messaging/contracts.ts';
import {
  getLlmConfig,
  setLlmConfig,
  isDomainWhitelisted,
  toggleDomain,
  getWhitelistedDomains,
  getFilterMode,
  setFilterMode,
  getFeatureToggles,
  toggleFeature,
  getBreathingLightColor,
  setBreathingLightColor,
} from '../infra/storage/state-store.ts';

import {
  FeatureRegistry,
  type FeatureModule,
} from '../infra/ui/feature-registry.ts';
import { OpenAiCompatibleClient } from '../infra/llm/client.ts';
import { TokenCounter } from '../infra/llm/token-counter.ts';
import { SignalCollector } from '../infra/recommendation/signal-collector.ts';
import { UserEmbeddingBuilder, type TopicVector } from '../infra/recommendation/user-embedding.ts';
import { CandidateGenerator, type Candidate } from '../infra/recommendation/candidate-gen.ts';
import { RecommendationScorer, type ScoredCandidate } from '../infra/recommendation/scorer.ts';
import { RecommendationFilter } from '../infra/recommendation/filter.ts';
import { RecommendationPipeline } from '../infra/recommendation/pipeline.ts';
import { ExtractionPlanInterpreter } from '../infra/extraction/interpreter.ts';
import { MarkdownConverter } from '../infra/extraction/markdown-converter.ts';

function createFetchImpl(
  handler: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
): typeof fetch {
  const wrapped: typeof fetch = ((input: string | URL | Request, init?: RequestInit) =>
    handler(input, init)) as typeof fetch;
  wrapped.preconnect = fetch.preconnect;
  return wrapped;
}

function createSseResponse(payload: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('integration flows', () => {
  beforeEach(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
    const { document: doc } = parseHTML('<!DOCTYPE html><html><body></body></html>');
    (globalThis as Record<string, unknown>).document = doc;
  });

  afterEach(async () => {
    await chrome.storage.local.clear();
    await chrome.storage.session.clear();
  });

  it('22.1 domain whitelist flow activates and deactivates features end-to-end', async () => {
    const domain = 'flow.example.com';
    const tab = { id: 11, url: `https://${domain}/article` } as chrome.tabs.Tab;

    expect(await isDomainWhitelisted(domain)).toBe(false);

    const whitelisted = await toggleDomain(domain);
    expect(whitelisted).toBe(true);
    expect(await isDomainWhitelisted(domain)).toBe(true);

    const registry = new FeatureRegistry();
    const feature: FeatureModule = {
      id: 'integration-feature',
      shouldActivate: mock((_url: string, context) => context.domain === domain),
      mount: mock(() => {}),
      unmount: mock(() => {}),
    };
    registry.register(feature);

    const isWhitelistedNow = await isDomainWhitelisted(domain);
    if (isWhitelistedNow) {
      registry.activateAll(document.body, {
        url: tab.url!,
        domain,
      });
    }

    expect(registry.getActive()).toEqual(['integration-feature']);

    const blacklisted = await toggleDomain(domain);
    expect(blacklisted).toBe(false);
    expect(await isDomainWhitelisted(domain)).toBe(false);

    if (!(await isDomainWhitelisted(domain))) {
      registry.deactivateAll();
    }
    expect(registry.getActive()).toEqual([]);
  });

  it('22.1b blacklist mode activates features on unlisted domains and blocks blacklisted ones', async () => {
    await setFilterMode('blacklist');
    expect(await getFilterMode()).toBe('blacklist');

    const activeDomain = 'allowed.dev';
    expect(await isDomainWhitelisted(activeDomain)).toBe(true);

    const blockedDomain = 'blocked.dev';
    await toggleDomain(blockedDomain);
    expect(await isDomainWhitelisted(blockedDomain)).toBe(false);

    const registry = new FeatureRegistry();
    const feature: FeatureModule = {
      id: 'blacklist-test-feature',
      shouldActivate: mock(() => true),
      mount: mock(() => {}),
      unmount: mock(() => {}),
    };
    registry.register(feature);

    if (await isDomainWhitelisted(activeDomain)) {
      registry.activateAll(document.body, { url: `https://${activeDomain}/page`, domain: activeDomain });
    }
    expect(registry.getActive()).toEqual(['blacklist-test-feature']);

    registry.deactivateAll();

    if (await isDomainWhitelisted(blockedDomain)) {
      registry.activateAll(document.body, { url: `https://${blockedDomain}/page`, domain: blockedDomain });
    }
    expect(registry.getActive()).toEqual([]);

    const list = await getWhitelistedDomains();
    expect(list).toContain(blockedDomain);

    await setFilterMode('whitelist');
  });

  it('22.2 llm streaming flow sends config headers, parses SSE, and records token usage', async () => {
    const sseData = 'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: {"choices":[{"delta":{"content":" world"}}]}\n\ndata: [DONE]\n\n';
    const config: LlmConfig = {
      url: 'https://api.openai.com/v1',
      apiKey: 'sk-integration',
      model: 'gpt-4o-mini',
    };

    const fetchMock = mock((input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe('https://api.openai.com/v1/chat/completions');
      expect(init?.headers).toEqual({
        Authorization: 'Bearer sk-integration',
        'Content-Type': 'application/json',
      });
      return Promise.resolve(createSseResponse(sseData));
    });

    const chunks: string[] = [];
    let finalResponse = '';

    const client = new OpenAiCompatibleClient(config, {
      fetchImpl: createFetchImpl((input, init) => fetchMock(input, init)),
      flushIntervalMs: 1,
    });

    const stream = client.streamCompletion(
      {
        featureId: 'web-summaries',
        stream: true,
        messages: [{ role: 'user', content: 'Say hello' }],
      },
      {
        onChunk: (chunk) => chunks.push(chunk),
        onDone: (full) => {
          finalResponse = full;
        },
      },
    );

    await stream.done;

    expect(chunks.join('')).toBe('Hello world');
    expect(finalResponse).toBe('Hello world');

    const counter = new TokenCounter();
    const usage = counter.recordUsage('web-summaries', 'Say hello', finalResponse);
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(0);
    expect(counter.getUsageRecords()).toHaveLength(1);
  });

  it('22.3 recommendation pipeline flow produces ranked filtered results', async () => {
    const capturedSignals: Array<{ type: string; value: number }> = [];
    const reporter = {
      report: mock((signal) => {
        capturedSignals.push({ type: signal.type, value: signal.value });
        return Promise.resolve();
      }),
    };

    const collector = new SignalCollector(reporter, {
      url: 'https://focus.dev/post',
      domain: 'focus.dev',
    });

    collector.startDwellTracking(1000);
    collector.stopDwellTracking(40_000);
    collector.reportScrollDepth(88);
    collector.reportClick();

    let embeddingStore: TopicVector | undefined;
    const embeddingBuilder = new UserEmbeddingBuilder({
      llmExtractTopics: mock(async () => ({ typescript: 0.9, productivity: 0.8 })),
      loadEmbedding: mock(async () => embeddingStore),
      saveEmbedding: mock(async (vector) => {
        embeddingStore = vector;
      }),
    });

    const embedding = await embeddingBuilder.refresh(
      capturedSignals.map((signal) => ({
        type: signal.type as 'dwell' | 'scroll' | 'click' | 'bounce' | 'return-visit',
        url: 'https://focus.dev/post',
        domain: 'focus.dev',
        value: signal.value,
        timestamp: Date.now(),
      })),
    );

    const candidateGen = new CandidateGenerator({
      getRecentHistory: mock(async () => [
        {
          url: 'https://focus.dev/deep-work',
          title: 'Deep Work',
          domain: 'focus.dev',
          topics: ['typescript', 'productivity'],
          dwellMs: 90_000,
          scrollDepth: 92,
          visitCount: 3,
          lastVisit: Date.now(),
        },
      ]),
      getUserEmbedding: mock(async () => embedding),
      getTrendingContent: mock(async () => [
        {
          url: 'https://focus.dev/flow-states',
          title: 'Flow States',
          domain: 'focus.dev',
          topics: ['productivity', 'typescript'],
        },
        {
          url: 'https://distract.dev/noise',
          title: 'Noise',
          domain: 'distract.dev',
          topics: ['celebrity'],
        },
      ]),
    }, {
      minPoolSize: 2,
      similarityThreshold: 0.25,
    });

    let scorerCheckpoint: { batchIndex: number; scored: ScoredCandidate[] } | undefined;
    const scorer = new RecommendationScorer({
      getUserEmbedding: mock(async () => embedding),
      batchLlmScore: mock(async (candidates: Candidate[]) =>
        candidates.map((candidate) => (candidate.domain === 'focus.dev' ? 0.95 : 0.2))),
      checkpoint: mock(async (batchIndex: number, scored: ScoredCandidate[]) => {
        scorerCheckpoint = { batchIndex, scored };
      }),
      getCheckpoint: mock(async () => scorerCheckpoint),
    });

    const filter = new RecommendationFilter({
      getWhitelistedDomains: mock(async () => ['focus.dev', '-distract.dev']),
      getFeedbackScores: mock(async () => ({})),
    });

    let pipelineCheckpoint: { stage: string; data: unknown } | undefined;
    const pipeline = new RecommendationPipeline({
      candidateGen,
      scorer,
      filter,
      saveCheckpoint: mock(async (stage: string, data: unknown) => {
        pipelineCheckpoint = { stage, data };
      }),
      loadCheckpoint: mock(async () => pipelineCheckpoint),
    });

    const ranked = await pipeline.run();

    expect(capturedSignals.length).toBeGreaterThan(0);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0]?.domain).toBe('focus.dev');
    expect(ranked.every((candidate) => candidate.domain !== 'distract.dev')).toBe(true);
  });

  it('22.4 content extraction flow interprets plan and falls back to markdown conversion', () => {
    const interpreter = new ExtractionPlanInterpreter();

    const html = `
      <main>
        <h1 class="title">Ship Better Tests</h1>
        <p class="score">Score: 97</p>
        <article class="content">Integration confidence is high.</article>
      </main>
    `;
    const plan = {
      version: 1,
      domain: 'example.com',
      selectors: {
        title: '.title',
        score: '.score',
      },
      transforms: [{ field: 'score', op: 'extractNumber' }],
      contentSelector: '.content',
      stripSelectors: [],
      primaryLinkSelector: 'a',
    };

    const interpreted = interpreter.execute(html, plan);
    expect(interpreted.success).toBe(true);
    expect(interpreted.data?.title).toBe('Ship Better Tests');
    expect(interpreted.data?.score).toBe(97);
    expect(interpreted.content).toContain('Integration confidence is high.');

    const fallbackHtml = '<section><h2>Fallback</h2><p>Converted markdown output.</p></section>';
    const markdown = new MarkdownConverter().convert(fallbackHtml);
    expect(markdown).toContain('## Fallback');
    expect(markdown).toContain('Converted markdown output.');
  });

  it('22.5 feature registry registers and activates all features on whitelisted page', () => {
    const registry = new FeatureRegistry();
    const mountA = mock(() => {});
    const mountB = mock(() => {});
    const mountC = mock(() => {});
    const unmountA = mock(() => {});
    const unmountB = mock(() => {});
    const unmountC = mock(() => {});

    const features: FeatureModule[] = [
      {
        id: 'f-a',
        shouldActivate: mock(() => true),
        mount: mountA,
        unmount: unmountA,
      },
      {
        id: 'f-b',
        shouldActivate: mock(() => true),
        mount: mountB,
        unmount: unmountB,
      },
      {
        id: 'f-c',
        shouldActivate: mock(() => true),
        mount: mountC,
        unmount: unmountC,
      },
    ];

    for (const feature of features) {
      registry.register(feature);
    }

    registry.activateAll(document.body, {
      url: 'https://whitelisted.dev/page',
      domain: 'whitelisted.dev',
    });

    expect(registry.getActive().sort()).toEqual(['f-a', 'f-b', 'f-c']);

    registry.deactivateAll();
    expect(registry.getActive()).toEqual([]);
  });

  it('22.6 settings page flow writes and reads config, toggles, whitelist, and breathing light color', async () => {
    await setLlmConfig({
      url: 'https://llm.example/v1',
      apiKey: 'sk-settings',
      model: 'gpt-4o-mini',
    });
    const llm = await getLlmConfig();
    expect(llm).toEqual({
      url: 'https://llm.example/v1',
      apiKey: 'sk-settings',
      model: 'gpt-4o-mini',
    });

    await toggleFeature('web-summaries', false);
    await toggleFeature('browser-agent', false);
    const toggles = await getFeatureToggles();
    expect(toggles['web-summaries']).toBe(false);
    expect(toggles['browser-agent']).toBe(false);

    await toggleDomain('docs.example.com');
    await toggleDomain('news.example.com');
    const domains = await getWhitelistedDomains();
    expect(domains).toContain('docs.example.com');
    expect(domains).toContain('news.example.com');

    await setBreathingLightColor('#22c55e');
    expect(await getBreathingLightColor()).toBe('#22c55e');
  });
});
