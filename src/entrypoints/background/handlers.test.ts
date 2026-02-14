import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import type {
  BrowsingContext,
  CompletionRequest,
  ExtractionPlan,
  ProtocolMap,
  TokenUsage,
  UserSignal,
} from '../../infra/messaging/contracts.ts';
import type { StreamSession } from '../../infra/llm/client.ts';
import { registerMessageHandlers, type BackgroundHandlerDeps } from './handlers.ts';

type RegisteredHandler<K extends keyof ProtocolMap> = (
  payload: { data: Parameters<ProtocolMap[K]>[0] },
) => Promise<ReturnType<ProtocolMap[K]>>;

describe('background message handlers', () => {
  let handlers: Partial<{ [K in keyof ProtocolMap]: RegisteredHandler<K> }>;
  let deps: BackgroundHandlerDeps;
  let streamCompletionMock: ReturnType<typeof mock>;

  beforeEach(async () => {
    handlers = {};

    const now = Date.now();
    const tokenUsage: TokenUsage[] = [
      {
        featureId: 'web-summaries',
        inputTokens: 10,
        outputTokens: 5,
        timestamp: now - 2 * 60 * 60 * 1000,
      },
      {
        featureId: 'browser-agent',
        inputTokens: 12,
        outputTokens: 6,
        timestamp: now - 8 * 24 * 60 * 60 * 1000,
      },
    ];

    streamCompletionMock = mock((_request: CompletionRequest) => {
      const session: StreamSession = {
        cancel: mock(() => {}),
        done: new Promise<void>(() => {}),
      };
      return session;
    });

    deps = {
      onMessage: ((name, handler) => {
        handlers[name] = handler as never;
      }) as BackgroundHandlerDeps['onMessage'],
      getLlmConfig: mock(async () => ({
        url: 'https://api.example.com/v1',
        apiKey: 'sk-test',
        model: 'gpt-test',
      })),
      requestCompletion: mock(async (_request: CompletionRequest) => 'completion-output'),
      streamCompletion: streamCompletionMock,
      countTokens: mock((text: string) => text.length),
      saveTokenUsage: mock(async (usage: TokenUsage) => {
        tokenUsage.push(usage);
      }),
      getTokenUsageRecords: mock(async () => tokenUsage),
      reportSignal: mock(async (_signal: UserSignal) => {}),
      getRecommendations: mock(async (_context: BrowsingContext) => [
        {
          url: 'https://focus.dev/deep-work',
          title: 'Deep Work',
          summary: 'Deep work guide',
          score: 0.92,
          source: 'in-network' as const,
        },
      ]),
      getExtractionPlanByDomain: mock(async (_domain: string) => ({
        version: 1,
        domain: 'focus.dev',
        selectors: { title: 'h1' },
        transforms: [],
        contentSelector: 'article',
        stripSelectors: [],
      } as ExtractionPlan)),
      generateExtractionPlan: mock(async (_domain: string, _html: string) => ({
        version: 1,
        domain: 'focus.dev',
        selectors: { title: 'h1' },
        transforms: [],
        contentSelector: 'article',
        stripSelectors: [],
      } as ExtractionPlan)),
      cacheExtractionPlan: mock(async (_domain: string, _plan: ExtractionPlan) => {}),
    };

    registerMessageHandlers(deps);
  });

  it('requestCompletion returns completion output and records token usage', async () => {
    const handler = handlers.requestCompletion;
    expect(handler).toBeDefined();

    const payload: CompletionRequest = {
      featureId: 'web-summaries',
      stream: false,
      messages: [{ role: 'user', content: 'Summarize this page' }],
    };

    const result = await handler!({ data: payload });

    expect(result).toBe('completion-output');
    expect(deps.requestCompletion).toHaveBeenCalledWith(payload);
    expect(deps.saveTokenUsage).toHaveBeenCalledTimes(1);
    expect(deps.countTokens).toHaveBeenCalled();
  });

  it('cancelCompletion aborts an active stream session', async () => {
    const requestHandler = handlers.requestCompletion;
    const cancelHandler = handlers.cancelCompletion;
    expect(requestHandler).toBeDefined();
    expect(cancelHandler).toBeDefined();

    const payload: CompletionRequest = {
      featureId: 'browser-agent',
      stream: true,
      messages: [{ role: 'user', content: 'Stream this response' }],
    };

    const jobId = await requestHandler!({ data: payload });

    await cancelHandler!({ data: { jobId } });

    const firstCall = streamCompletionMock.mock.results[0]?.value as StreamSession;
    expect(typeof jobId).toBe('string');
    expect(firstCall).toBeDefined();
    expect(firstCall.cancel).toHaveBeenCalledTimes(1);
  });

  it('reportSignal stores user signal', async () => {
    const handler = handlers.reportSignal;
    expect(handler).toBeDefined();

    const signal: UserSignal = {
      type: 'click',
      url: 'https://focus.dev/deep-work',
      domain: 'focus.dev',
      value: 1,
      timestamp: Date.now(),
    };

    await handler!({ data: signal });

    expect(deps.reportSignal).toHaveBeenCalledWith(signal);
  });

  it('getRecommendations returns mapped recommended pages', async () => {
    const handler = handlers.getRecommendations;
    expect(handler).toBeDefined();

    const context: BrowsingContext = {
      url: 'https://focus.dev',
      domain: 'focus.dev',
      title: 'Focus',
      topics: ['focus', 'productivity'],
    };

    const result = await handler!({ data: context });

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      url: 'https://focus.dev/deep-work',
      title: 'Deep Work',
      summary: 'Deep work guide',
      score: 0.92,
      source: 'in-network',
    });
  });

  it('getExtractionPlan returns cached plan for domain', async () => {
    const handler = handlers.getExtractionPlan;
    expect(handler).toBeDefined();

    const result = await handler!({ data: { domain: 'focus.dev' } });

    expect(result?.domain).toBe('focus.dev');
    expect(deps.getExtractionPlanByDomain).toHaveBeenCalledWith('focus.dev');
  });

  it('generateExtractionPlan triggers generation, cache, and returns a job id', async () => {
    const handler = handlers.generateExtractionPlan;
    expect(handler).toBeDefined();

    const result = await handler!({ data: { domain: 'focus.dev', html: '<html></html>' } });

    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
    expect(deps.generateExtractionPlan).toHaveBeenCalledWith('focus.dev', '<html></html>');
    expect(deps.cacheExtractionPlan).toHaveBeenCalledTimes(1);
  });

  it('openBackgroundTab creates tab with active: false', async () => {
    const handler = handlers.openBackgroundTab;
    expect(handler).toBeDefined();

    const tabsCreateMock = mock(async () => ({ id: 99 }));
    (chrome.tabs as Record<string, unknown>).create = tabsCreateMock;

    await handler!({ data: { url: 'https://example.com/article' } });

    expect(tabsCreateMock).toHaveBeenCalledWith({
      url: 'https://example.com/article',
      active: false,
    });
  });

  it('openBackgroundTab ignores empty URL without throwing', async () => {
    const handler = handlers.openBackgroundTab;
    expect(handler).toBeDefined();

    const tabsCreateMock = mock(async () => ({ id: 99 }));
    (chrome.tabs as Record<string, unknown>).create = tabsCreateMock;

    await handler!({ data: { url: '' } });

    expect(tabsCreateMock).not.toHaveBeenCalled();
  });

  it('openBackgroundTab ignores URL without protocol', async () => {
    const handler = handlers.openBackgroundTab;
    expect(handler).toBeDefined();

    const tabsCreateMock = mock(async () => ({ id: 99 }));
    (chrome.tabs as Record<string, unknown>).create = tabsCreateMock;

    await handler!({ data: { url: 'not-a-url' } });

    expect(tabsCreateMock).not.toHaveBeenCalled();
  });

  it('openSettings creates background tab with settings URL when no tab exists', async () => {
    const handler = handlers.openSettings;
    expect(handler).toBeDefined();

    const tabsQueryMock = mock(async () => []);
    const tabsCreateMock = mock(async () => ({ id: 42 }));
    (chrome.tabs as Record<string, unknown>).query = tabsQueryMock;
    (chrome.tabs as Record<string, unknown>).create = tabsCreateMock;

    await handler!({ data: undefined as never });

    expect(tabsQueryMock).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/settings.html',
    });
    expect(tabsCreateMock).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/settings.html',
      active: false,
    });
  });

  it('openSettings activates existing tab instead of creating new one', async () => {
    const handler = handlers.openSettings;
    expect(handler).toBeDefined();

    const tabsQueryMock = mock(async () => [{ id: 7 }]);
    const tabsCreateMock = mock(async () => ({ id: 99 }));
    const tabsUpdateMock = mock(async () => ({}));
    (chrome.tabs as Record<string, unknown>).query = tabsQueryMock;
    (chrome.tabs as Record<string, unknown>).create = tabsCreateMock;
    (chrome.tabs as Record<string, unknown>).update = tabsUpdateMock;

    await handler!({ data: undefined as never });

    expect(tabsQueryMock).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/settings.html',
    });
    expect(tabsUpdateMock).toHaveBeenCalledWith(7, { active: true });
    expect(tabsCreateMock).not.toHaveBeenCalled();
  });

  it('getTokenUsage filters records for selected period', async () => {
    const handler = handlers.getTokenUsage;
    expect(handler).toBeDefined();

    const result = await handler!({ data: { period: 'today' } });

    expect(result).toHaveLength(1);
    expect(result[0]?.featureId).toBe('web-summaries');
  });
});
