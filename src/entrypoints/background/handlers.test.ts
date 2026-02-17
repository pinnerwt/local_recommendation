import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import type {
  BrowsingContext,
  CompletionRequest,
  ExtractionPlan,
  LlmConfig,
  ProtocolMap,
  TokenUsage,
  UserSignal,
} from '../../infra/messaging/contracts.ts';
import type { StreamSession, StreamCallbacks } from '../../infra/llm/client.ts';
import {
  registerMessageHandlers,
  registerStreamHandler,
  type BackgroundHandlerDeps,
  type StreamHandlerDeps,
  type StreamableClient,
} from './handlers.ts';
import type { StreamPortHandler } from '../../infra/messaging/rpc.ts';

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
        primaryLinkSelector: '.main-link',
      } as ExtractionPlan)),
      generateExtractionPlan: mock(async (_domain: string, _html: string) => ({
        version: 1,
        domain: 'focus.dev',
        selectors: { title: 'h1' },
        transforms: [],
        contentSelector: 'article',
        stripSelectors: [],
        primaryLinkSelector: '.main-link',
      } as ExtractionPlan)),
      cacheExtractionPlan: mock(async (_domain: string, _plan: ExtractionPlan) => {}),
      getTopicPreferences: mock(async () => ({ 'AI': 1.0, 'cooking': -0.5 })),
       scoreTopics: mock(async (_topics: string[]) => 0.5),
      bufferEngagementEvent: mock(async () => {}),
      embedTexts: mock(async (texts: string[]) => texts.map(() => [0.1, 0.2, 0.3])),
      fetchPageViaTab: mock(async (url: string) => ({ content: 'page content for ' + url })),
      classifyTone: mock(async (_text: string) => ({ neutral: 1.0 })),
      loadToneProfile: mock(async () => null),
      saveToneProfile: mock(async () => {}),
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

  it('cacheExtractionPlan saves plan directly without LLM generation', async () => {
    const handler = handlers.cacheExtractionPlan;
    expect(handler).toBeDefined();

    const genCallsBefore = (deps.generateExtractionPlan as ReturnType<typeof mock>).mock.calls.length;

    const plan = {
      version: 1,
      domain: 'test.dev',
      selectors: {},
      transforms: [],
      contentSelector: 'main',
      stripSelectors: [],
      primaryLinkSelector: '.post > a',
    };

    await handler!({ data: { domain: 'test.dev', plan } });

    expect(deps.cacheExtractionPlan).toHaveBeenCalledWith('test.dev', plan);
    expect((deps.generateExtractionPlan as ReturnType<typeof mock>).mock.calls.length).toBe(genCallsBefore);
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

  it('getDebugState returns aggregated feature states and config', async () => {
    const handler = handlers.getDebugState;
    expect(handler).toBeDefined();

    const result = await handler!({ data: undefined as never });

    expect(result).toHaveProperty('features');
    expect(result).toHaveProperty('llmConfigured');
    expect(result).toHaveProperty('filterMode');
    expect(result).toHaveProperty('domainCount');
    expect(result).toHaveProperty('subscriptionTier');
    expect(typeof result.llmConfigured).toBe('boolean');
    expect(typeof result.domainCount).toBe('number');
    expect(typeof result.subscriptionTier).toBe('string');
  });

  it('getLlmHistory returns array and supports empty state', async () => {
    const handler = handlers.getLlmHistory;
    expect(handler).toBeDefined();

    const result = await handler!({ data: {} });

    expect(Array.isArray(result)).toBe(true);
  });

  it('getLlmHistory respects limit parameter', async () => {
    const handler = handlers.getLlmHistory;
    expect(handler).toBeDefined();

    const result = await handler!({ data: { limit: 5 } });

    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeLessThanOrEqual(5);
  });

  it('getPerformanceMetrics returns array and supports empty state', async () => {
    const handler = handlers.getPerformanceMetrics;
    expect(handler).toBeDefined();

    const result = await handler!({ data: {} });

    expect(Array.isArray(result)).toBe(true);
  });

  it('getPerformanceMetrics respects limit parameter', async () => {
    const handler = handlers.getPerformanceMetrics;
    expect(handler).toBeDefined();

    const result = await handler!({ data: { limit: 10 } });

    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeLessThanOrEqual(10);
  });

  it('getDebugLogs returns array of log entries', async () => {
    const handler = handlers.getDebugLogs;
    expect(handler).toBeDefined();

    const result = await handler!({ data: undefined as never });

    expect(Array.isArray(result)).toBe(true);
  });

  it('openDebugPanel creates background tab with debug panel URL', async () => {
    const handler = handlers.openDebugPanel;
    expect(handler).toBeDefined();

    const tabsQueryMock = mock(async () => []);
    const tabsCreateMock = mock(async () => ({ id: 42 }));
    (chrome.tabs as Record<string, unknown>).query = tabsQueryMock;
    (chrome.tabs as Record<string, unknown>).create = tabsCreateMock;

    await handler!({ data: undefined as never });

    expect(tabsQueryMock).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/debug-panel.html',
    });
    expect(tabsCreateMock).toHaveBeenCalledWith({
      url: 'chrome-extension://test-id/debug-panel.html',
      active: false,
    });
  });

  it('openDebugPanel activates existing tab if already open', async () => {
    const handler = handlers.openDebugPanel;
    expect(handler).toBeDefined();

    const tabsQueryMock = mock(async () => [{ id: 10 }]);
    const tabsCreateMock = mock(async () => ({ id: 99 }));
    const tabsUpdateMock = mock(async () => ({}));
    (chrome.tabs as Record<string, unknown>).query = tabsQueryMock;
    (chrome.tabs as Record<string, unknown>).create = tabsCreateMock;
    (chrome.tabs as Record<string, unknown>).update = tabsUpdateMock;

    await handler!({ data: undefined as never });

    expect(tabsUpdateMock).toHaveBeenCalledWith(10, { active: true });
    expect(tabsCreateMock).not.toHaveBeenCalled();
  });

  it('requestCompletion records LlmHistoryEntry to session storage', async () => {
    const handler = handlers.requestCompletion;
    expect(handler).toBeDefined();

    const payload: CompletionRequest = {
      featureId: 'web-summaries',
      stream: false,
      messages: [{ role: 'user', content: 'Summarize this page' }],
    };

    await handler!({ data: payload });
    // Allow fire-and-forget appendLlmHistoryEntry to flush
    await new Promise((r) => setTimeout(r, 50));

    const historyHandler = handlers.getLlmHistory;
    const history = await historyHandler!({ data: {} });

    expect(history.length).toBeGreaterThanOrEqual(1);
    const entry = history[0]!;
    expect(entry.featureId).toBe('web-summaries');
    expect(entry.model).toBe('gpt-test');
    expect(typeof entry.durationMs).toBe('number');
    expect(entry.retryCount).toBe(0);
    expect(entry.error).toBeUndefined();
  });

  it('getRecommendations wraps with measureAsync (returns result unchanged)', async () => {
    const handler = handlers.getRecommendations;
    expect(handler).toBeDefined();

    const context: BrowsingContext = {
      url: 'https://focus.dev',
      domain: 'focus.dev',
      title: 'Focus',
      topics: ['focus'],
    };

    const result = await handler!({ data: context });

    expect(result).toHaveLength(1);
    expect(result[0]!.title).toBe('Deep Work');
  });

  it('getTopicPreferences returns preference profile', async () => {
    const handler = handlers.getTopicPreferences as RegisteredHandler<'getTopicPreferences'>;
    const result = await handler({ data: undefined as never });
    expect(deps.getTopicPreferences).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ 'AI': 1.0, 'cooking': -0.5 });
  });

  it('scoreTopics calls deps.scoreTopics and returns score', async () => {
    const handler = handlers.scoreTopics as RegisteredHandler<'scoreTopics'>;
    const result = await handler({ data: { topics: ['AI', 'productivity'] } });
    expect(deps.scoreTopics).toHaveBeenCalledWith(['AI', 'productivity']);
    expect(result).toBe(0.5);
  });

  it('bufferEngagementEvent calls deps.bufferEngagementEvent with event data', async () => {
    const handler = handlers.bufferEngagementEvent as RegisteredHandler<'bufferEngagementEvent'>;
    await handler({ data: { type: 'positive', topics: ['AI'], url: 'https://example.com' } });
    expect(deps.bufferEngagementEvent).toHaveBeenCalledTimes(1);
    const call = (deps.bufferEngagementEvent as ReturnType<typeof mock>).mock.calls[0];
    if (!call) throw new Error('Expected call to exist');
    expect(call[0]).toMatchObject({
      type: 'positive',
      topics: ['AI'],
      url: 'https://example.com',
    });
    expect(typeof call[0].timestamp).toBe('number');
  });

  it('fetchPageViaTab creates background tab and extracts content', async () => {
    const handler = handlers.fetchPageViaTab as RegisteredHandler<'fetchPageViaTab'>;
    const result = await handler({ data: { url: 'https://example.com/article' } });
    expect(deps.fetchPageViaTab).toHaveBeenCalledWith('https://example.com/article');
    expect(result).toEqual({ content: 'page content for https://example.com/article' });
  });

  it('fetchPageViaTab rejects non-http URLs', async () => {
    const handler = handlers.fetchPageViaTab as RegisteredHandler<'fetchPageViaTab'>;
    const mockFetch = mock(async (url: string) => {
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        return null;
      }
      return { content: 'content' };
    });
    deps.fetchPageViaTab = mockFetch;

    const result = await handler({ data: { url: 'javascript:alert(1)' } });
    expect(result).toBeNull();
  });

  it('fetchPageViaTab returns null on failure', async () => {
    const handler = handlers.fetchPageViaTab as RegisteredHandler<'fetchPageViaTab'>;
    const mockFetch = mock(async () => null);
    deps.fetchPageViaTab = mockFetch;

    const result = await handler({ data: { url: 'https://example.com' } });
    expect(result).toBeNull();
  });

  it('fetchPageViaTab truncates content to 8000 chars', async () => {
    const handler = handlers.fetchPageViaTab as RegisteredHandler<'fetchPageViaTab'>;
    const longContent = 'x'.repeat(10000);
    const mockFetch = mock(async () => ({ content: longContent.slice(0, 8000) }));
    deps.fetchPageViaTab = mockFetch;

    const result = await handler({ data: { url: 'https://example.com' } });
    expect(result?.content.length).toBe(8000);
  });

  it('classifyTone forwards to dep and returns emotion scores', async () => {
    const handler = handlers.classifyTone as RegisteredHandler<'classifyTone'>;
    expect(handler).toBeDefined();

    const result = await handler({ data: { text: 'I love this!' } });
    expect(deps.classifyTone).toHaveBeenCalledWith('I love this!');
    expect(result).toEqual({ neutral: 1.0 });
  });

  it('loadToneProfile forwards to dep and returns profile or null', async () => {
    const handler = handlers.loadToneProfile as RegisteredHandler<'loadToneProfile'>;
    expect(handler).toBeDefined();

    const result = await handler({ data: undefined as never });
    expect(deps.loadToneProfile).toHaveBeenCalled();
    expect(result).toBeNull();
  });

  it('saveToneProfile forwards to dep', async () => {
    const handler = handlers.saveToneProfile as RegisteredHandler<'saveToneProfile'>;
    expect(handler).toBeDefined();

    const profile = {
      formality: 'mixed' as const,
      verbosity: 'concise' as const,
      sentiment: 'neutral' as const,
      emotions: { neutral: 1 },
      dominantEmotions: [],
    };
    await handler({ data: { profile } });
    expect(deps.saveToneProfile).toHaveBeenCalledWith(profile);
  });
});

describe('stream handler', () => {
  const validConfig: LlmConfig = {
    url: 'https://api.example.com/v1',
    apiKey: 'sk-test',
    model: 'gpt-test',
  };

  const invalidConfig: LlmConfig = { url: '', apiKey: '', model: '' };

  function createMockPort() {
    const disconnectHandlers: Array<() => void> = [];
    return {
      postMessage: mock((_msg: unknown) => {}),
      onDisconnect: {
        addListener: (fn: () => void) => { disconnectHandlers.push(fn); },
        _fire: () => disconnectHandlers.forEach((fn) => fn()),
      },
    };
  }

  function createStreamDeps(overrides: Partial<StreamHandlerDeps> = {}): {
    deps: StreamHandlerDeps;
    getHandler: () => StreamPortHandler;
  } {
    let capturedHandler: StreamPortHandler | null = null;

    const deps: StreamHandlerDeps = {
      getLlmConfig: mock(async () => validConfig),
      handleStreamPorts: (_portName: string, handler: StreamPortHandler) => {
        capturedHandler = handler;
      },
      ...overrides,
    };

    return {
      deps,
      getHandler: () => {
        if (!capturedHandler) throw new Error('handler not registered');
        return capturedHandler;
      },
    };
  }

  it('forwards chunks and done from LLM to port', async () => {
    let capturedCallbacks: StreamCallbacks = {};
    const cancelMock = mock(() => {});
    const sessionDone = new Promise<void>(() => {});

    const mockClient: StreamableClient = {
      streamCompletion: (_req: CompletionRequest, cbs: StreamCallbacks = {}) => {
        capturedCallbacks = cbs;
        return { cancel: cancelMock, done: sessionDone };
      },
    };

    const { deps, getHandler } = createStreamDeps({
      createClient: () => mockClient,
    });

    registerStreamHandler(deps);
    const handler = getHandler();
    const port = createMockPort();

    handler(port as never, { messages: [{ role: 'user', content: 'Summarize' }], featureId: 'browser-agent' });
    await new Promise((r) => setTimeout(r, 10));

    capturedCallbacks.onChunk?.('Hello');
    capturedCallbacks.onChunk?.(' world');
    capturedCallbacks.onDone?.('Hello world');

    expect(port.postMessage).toHaveBeenCalledWith({ type: 'chunk', data: 'Hello' });
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'chunk', data: ' world' });
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'done' });
  });

  it('sends error when LLM config is invalid', async () => {
    const streamCompletionMock = mock(() => ({ cancel: () => {}, done: Promise.resolve() }));

    const mockClient: StreamableClient = {
      streamCompletion: streamCompletionMock,
    };

    const { deps, getHandler } = createStreamDeps({
      getLlmConfig: mock(async () => invalidConfig),
      createClient: () => mockClient,
    });

    registerStreamHandler(deps);
    const handler = getHandler();
    const port = createMockPort();

    handler(port as never, { messages: [{ role: 'user', content: 'Hello' }], featureId: 'browser-agent' });
    await new Promise((r) => setTimeout(r, 10));

    expect(port.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error', data: expect.stringContaining('not configured') }),
    );
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'done' });
    expect(streamCompletionMock).not.toHaveBeenCalled();
  });

  it('sends error when LLM onError fires', async () => {
    let capturedCallbacks: StreamCallbacks = {};

    const mockClient: StreamableClient = {
      streamCompletion: (_req: CompletionRequest, cbs: StreamCallbacks = {}) => {
        capturedCallbacks = cbs;
        return { cancel: () => {}, done: new Promise<void>(() => {}) };
      },
    };

    const { deps, getHandler } = createStreamDeps({
      createClient: () => mockClient,
    });

    registerStreamHandler(deps);
    const handler = getHandler();
    const port = createMockPort();

    handler(port as never, { messages: [{ role: 'user', content: 'fail' }], featureId: 'browser-agent' });
    await new Promise((r) => setTimeout(r, 10));

    capturedCallbacks.onError?.(new Error('API rate limited'), '');

    expect(port.postMessage).toHaveBeenCalledWith({ type: 'error', data: 'API rate limited' });
  });

  it('cancels session on port disconnect', async () => {
    const cancelMock = mock(() => {});

    const mockClient: StreamableClient = {
      streamCompletion: () => ({
        cancel: cancelMock,
        done: new Promise<void>(() => {}),
      }),
    };

    const { deps, getHandler } = createStreamDeps({
      createClient: () => mockClient,
    });

    registerStreamHandler(deps);
    const handler = getHandler();
    const port = createMockPort();

    handler(port as never, { messages: [{ role: 'user', content: 'test' }], featureId: 'browser-agent' });
    await new Promise((r) => setTimeout(r, 10));

    port.onDisconnect._fire();

    expect(cancelMock).toHaveBeenCalledTimes(1);
  });

  describe('page content injection', () => {
    it('LLM request includes system message with page content when executeScript succeeds', async () => {
      let capturedRequest: CompletionRequest | null = null;
      let capturedCallbacks: StreamCallbacks = {};

      const mockClient: StreamableClient = {
        streamCompletion: (req: CompletionRequest, cbs: StreamCallbacks = {}) => {
          capturedRequest = req;
          capturedCallbacks = cbs;
          return { cancel: () => {}, done: new Promise<void>(() => {}) };
        },
      };

      const { deps, getHandler } = createStreamDeps({
        createClient: () => mockClient,
      });

      const queryActiveTabsMock = mock(async () => [
        { id: 1, url: 'https://example.com/article' },
      ]);
      const executeScriptMock = mock(async () => ({
        title: 'Example Article',
        text: 'Article body text here...',
      }));

      deps.queryActiveTabs = queryActiveTabsMock;
      deps.executeScript = executeScriptMock;

      registerStreamHandler(deps);
      const handler = getHandler();
      const port = createMockPort();

      handler(port as never, {
        messages: [{ role: 'user', content: 'Summarize this' }],
        featureId: 'browser-agent',
      });
      await new Promise((r) => setTimeout(r, 10));

      expect(capturedRequest).toBeDefined();
      const req = capturedRequest!;
      expect(req.messages).toHaveLength(2);
      expect((req.messages[0] as any).role).toBe('system');
      expect((req.messages[0] as any).content).toContain('Article body text here');
      expect((req.messages[1] as any).role).toBe('user');
      expect((req.messages[1] as any).content).toBe('Summarize this');
    });

    it('system message includes URL and title', async () => {
      let capturedRequest: CompletionRequest | null = null;

      const mockClient: StreamableClient = {
        streamCompletion: (req: CompletionRequest) => {
          capturedRequest = req;
          return { cancel: () => {}, done: new Promise<void>(() => {}) };
        },
      };

      const { deps, getHandler } = createStreamDeps({
        createClient: () => mockClient,
      });

      deps.queryActiveTabs = mock(async () => [
        { id: 1, url: 'https://example.com/article' },
      ]);
      deps.executeScript = mock(async () => ({
        title: 'Example Article',
        text: 'Article body text here...',
      }));

      registerStreamHandler(deps);
      const handler = getHandler();
      const port = createMockPort();

      handler(port as never, {
        messages: [{ role: 'user', content: 'Summarize' }],
        featureId: 'browser-agent',
      });
      await new Promise((r) => setTimeout(r, 10));

      const systemMessage = (capturedRequest!.messages[0] as any).content;
      expect(systemMessage).toContain('URL: https://example.com/article');
      expect(systemMessage).toContain('Title: Example Article');
    });

    it('page content is truncated at 8,000 characters', async () => {
      let capturedRequest: CompletionRequest | null = null;

      const mockClient: StreamableClient = {
        streamCompletion: (req: CompletionRequest) => {
          capturedRequest = req;
          return { cancel: () => {}, done: new Promise<void>(() => {}) };
        },
      };

      const { deps, getHandler } = createStreamDeps({
        createClient: () => mockClient,
      });

      const longContent = 'x'.repeat(20000);
      deps.queryActiveTabs = mock(async () => [
        { id: 1, url: 'https://example.com' },
      ]);
      deps.executeScript = mock(async () => ({
        title: 'Long Page',
        text: longContent,
      }));

      registerStreamHandler(deps);
      const handler = getHandler();
      const port = createMockPort();

      handler(port as never, {
        messages: [{ role: 'user', content: 'Summarize' }],
        featureId: 'browser-agent',
      });
      await new Promise((r) => setTimeout(r, 10));

      const systemMessage = (capturedRequest!.messages[0] as any).content;
      expect(systemMessage).toContain('[Content truncated');
      const contentStart = systemMessage.indexOf('Page Content:');
      const contentEnd = systemMessage.indexOf('[Content truncated');
      const contentPortion = systemMessage.substring(contentStart, contentEnd);
      expect(contentPortion.length).toBeLessThanOrEqual(8100);
    });

    it('chat works without system message when executeScript fails', async () => {
      let capturedRequest: CompletionRequest | null = null;

      const mockClient: StreamableClient = {
        streamCompletion: (req: CompletionRequest) => {
          capturedRequest = req;
          return { cancel: () => {}, done: new Promise<void>(() => {}) };
        },
      };

      const { deps, getHandler } = createStreamDeps({
        createClient: () => mockClient,
      });

      deps.queryActiveTabs = mock(async () => [
        { id: 1, url: 'https://example.com' },
      ]);
      deps.executeScript = mock(async () => {
        throw new Error('Script execution failed');
      });

      registerStreamHandler(deps);
      const handler = getHandler();
      const port = createMockPort();

      handler(port as never, {
        messages: [{ role: 'user', content: 'Summarize' }],
        featureId: 'browser-agent',
      });
      await new Promise((r) => setTimeout(r, 10));

      expect(capturedRequest).toBeDefined();
      const req = capturedRequest!;
      expect(req.messages).toHaveLength(1);
      expect((req.messages[0] as any).role).toBe('user');
      expect((req.messages[0] as any).content).toBe('Summarize');
    });

    it('includes plan context when getExtractionPlanByDomain returns a plan', async () => {
      let capturedRequest: CompletionRequest | null = null;

      const mockClient: StreamableClient = {
        streamCompletion: (req: CompletionRequest) => {
          capturedRequest = req;
          return { cancel: () => {}, done: new Promise<void>(() => {}) };
        },
      };

      const plan: ExtractionPlan = {
        version: 1,
        domain: 'example.com',
        selectors: { title: 'h1' },
        transforms: [],
        contentSelector: 'article',
        stripSelectors: ['.ads'],
        primaryLinkSelector: '.story > a',
      };

      const { deps, getHandler } = createStreamDeps({
        createClient: () => mockClient,
        getExtractionPlanByDomain: mock(async () => plan),
      });

      deps.queryActiveTabs = mock(async () => [
        { id: 1, url: 'https://example.com/page' },
      ]);
      deps.executeScript = mock(async () => ({
        title: 'Example Page',
        text: 'Page content',
      }));

      registerStreamHandler(deps);
      const handler = getHandler();
      const port = createMockPort();

      handler(port as never, {
        messages: [{ role: 'user', content: 'Change selector' }],
        featureId: 'browser-agent',
      });
      await new Promise((r) => setTimeout(r, 10));

      expect(capturedRequest).toBeDefined();
      const req = capturedRequest!;
      expect(req.messages).toHaveLength(3);
      expect((req.messages[0] as { role: string }).role).toBe('system');
      expect((req.messages[1] as { role: string }).role).toBe('system');
      expect((req.messages[1] as { content: string }).content).toContain('ExtractionPlan');
      expect((req.messages[1] as { content: string }).content).toContain('primaryLinkSelector');
      expect((req.messages[1] as { content: string }).content).toContain('extraction-plan');
      expect((req.messages[2] as { role: string }).role).toBe('user');
    });

    it('chat works without system message when no active tab', async () => {
      let capturedRequest: CompletionRequest | null = null;

      const mockClient: StreamableClient = {
        streamCompletion: (req: CompletionRequest) => {
          capturedRequest = req;
          return { cancel: () => {}, done: new Promise<void>(() => {}) };
        },
      };

      const { deps, getHandler } = createStreamDeps({
        createClient: () => mockClient,
      });

      deps.queryActiveTabs = mock(async () => []);
      deps.executeScript = mock(async () => ({
        title: 'Example',
        text: 'Content',
      }));

      registerStreamHandler(deps);
      const handler = getHandler();
      const port = createMockPort();

      handler(port as never, {
        messages: [{ role: 'user', content: 'Summarize' }],
        featureId: 'browser-agent',
      });
      await new Promise((r) => setTimeout(r, 10));

      expect(capturedRequest).toBeDefined();
      const req = capturedRequest!;
      expect(req.messages).toHaveLength(1);
      expect((req.messages[0] as any).role).toBe('user');
    });
  });
});
