import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { parseHTML } from 'linkedom';
import {
  Predictor,
  type Prediction,
  type PredictionContext,
  type PredictorDeps,
} from './predictor.ts';
import {
  PreSummarizer,
  type PreSummary,
  type SummarizerDeps,
} from './pre-summarizer.ts';
import {
  createUpNextBubbleController,
  type BubbleDeps,
  type BubbleState,
  type BubbleItem,
} from './up-next-bubble.ts';

const sendMessageStub = mock(async (_type: string, _payload?: unknown): Promise<unknown> => '[]');

mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageStub,
}));

describe('Predictor', () => {
  let deps: PredictorDeps;
  let predictor: Predictor;

  const context: PredictionContext = {
    currentUrl: 'https://example.com/current',
    currentTitle: 'Current Page',
    outgoingLinks: [
      { url: 'https://example.com/next-1', text: 'Next 1' },
      { url: 'https://example.com/next-2', text: 'Next 2' },
    ],
    pageTopics: ['productivity', 'ai'],
  };

  beforeEach(() => {
    deps = {
      llmPredict: mock(async () => []),
    };
    predictor = new Predictor(deps);
  });

  it('returns predictions sorted by confidence descending', async () => {
    deps.llmPredict = mock(async () => [
      { url: 'https://example.com/2', title: 'Second', confidence: 0.4 },
      { url: 'https://example.com/1', title: 'First', confidence: 0.9 },
      { url: 'https://example.com/3', title: 'Third', confidence: 0.7 },
    ]);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result.map((p) => p.url)).toEqual([
      'https://example.com/1',
      'https://example.com/3',
      'https://example.com/2',
    ]);
  });

  it('limits to max 3 predictions', async () => {
    deps.llmPredict = mock(async () => [
      { url: 'https://example.com/1', title: '1', confidence: 0.99 },
      { url: 'https://example.com/2', title: '2', confidence: 0.88 },
      { url: 'https://example.com/3', title: '3', confidence: 0.77 },
      { url: 'https://example.com/4', title: '4', confidence: 0.66 },
    ]);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result).toHaveLength(3);
    expect(result.map((p) => p.url)).toEqual([
      'https://example.com/1',
      'https://example.com/2',
      'https://example.com/3',
    ]);
  });

  it('filters out current URL from predictions', async () => {
    deps.llmPredict = mock(async () => [
      {
        url: 'https://example.com/current',
        title: 'Current Again',
        confidence: 1,
      },
      { url: 'https://example.com/next', title: 'Next', confidence: 0.8 },
    ]);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://example.com/next');
  });

  it('passes context to LLM predict function', async () => {
    const llmPredict = mock(async () => [] as Prediction[]);
    deps.llmPredict = llmPredict;
    predictor = new Predictor(deps);

    await predictor.predict(context);

    expect(llmPredict).toHaveBeenCalledTimes(1);
    expect(llmPredict).toHaveBeenCalledWith(context);
  });

  it('returns empty array when LLM returns no predictions', async () => {
    deps.llmPredict = mock(async () => []);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result).toEqual([]);
  });

  it('preserves negative confidence values', async () => {
    deps.llmPredict = mock(async () => [
      { url: 'https://example.com/neg', title: 'Negative', confidence: -0.5 },
    ]);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result[0]!.confidence).toBe(-0.5);
  });

  it('clamps confidence at lower bound -1', async () => {
    deps.llmPredict = mock(async () => [
      { url: 'https://example.com/low', title: 'Too Low', confidence: -2.0 },
    ]);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result[0]!.confidence).toBe(-1.0);
  });

  it('clamps confidence at upper bound 1', async () => {
    deps.llmPredict = mock(async () => [
      { url: 'https://example.com/high', title: 'Too High', confidence: 1.5 },
    ]);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result[0]!.confidence).toBe(1.0);
  });

  it('sorts mixed positive and negative confidences correctly', async () => {
    deps.llmPredict = mock(async () => [
      { url: 'https://example.com/a', title: 'A', confidence: -0.3 },
      { url: 'https://example.com/b', title: 'B', confidence: 0.9 },
      { url: 'https://example.com/c', title: 'C', confidence: 0.4 },
    ]);
    predictor = new Predictor(deps);

    const result = await predictor.predict(context);

    expect(result.map((p) => p.url)).toEqual([
      'https://example.com/b',
      'https://example.com/c',
      'https://example.com/a',
    ]);
  });
});

describe('PreSummarizer', () => {
  let deps: SummarizerDeps;
  let preSummarizer: PreSummarizer;

  const predictions: Prediction[] = [
    { url: 'https://example.com/a', title: 'A', confidence: 0.95 },
    { url: 'https://example.com/b', title: 'B', confidence: 0.85 },
    { url: 'https://example.com/c', title: 'C', confidence: 0.75 },
    { url: 'https://example.com/d', title: 'D', confidence: 0.25 },
    { url: 'https://example.com/e', title: 'E', confidence: 0.15 },
  ];

  beforeEach(() => {
    deps = {
      fetchAndExtract: mock(async (url: string) => `# content for ${url}`),
      llmSummarize: mock(async (_content: string, url: string) => `summary ${url}`),
      cacheGet: mock(async () => undefined),
      cachePut: mock(async () => {}),
    };
    preSummarizer = new PreSummarizer(deps);
  });

  it('summarizes predicted page and caches result', async () => {
    const [first] = await preSummarizer.preSummarize([predictions[0]!]);

    expect(first).toEqual({
      url: 'https://example.com/a',
      title: 'A',
      summary: 'summary https://example.com/a',
    });
    expect(deps.fetchAndExtract).toHaveBeenCalledWith('https://example.com/a');
    expect(deps.llmSummarize).toHaveBeenCalledTimes(1);
    expect(deps.cachePut).toHaveBeenCalledWith(first);
  });

  it('returns cached summary without re-fetching', async () => {
    const cached: PreSummary = {
      url: 'https://example.com/a',
      title: 'A',
      summary: 'from cache',
    };
    deps.cacheGet = mock(async () => cached);
    preSummarizer = new PreSummarizer(deps);

    const result = await preSummarizer.preSummarize([predictions[0]!]);

    expect(result).toEqual([cached]);
    expect(deps.fetchAndExtract).not.toHaveBeenCalled();
    expect(deps.llmSummarize).not.toHaveBeenCalled();
    expect(deps.cachePut).not.toHaveBeenCalled();
  });

  it('only summarizes predictions with confidence > 0.3', async () => {
    const result = await preSummarizer.preSummarize(predictions);

    expect(result.some((s) => s.url === 'https://example.com/d')).toBe(false);
    expect(result.some((s) => s.url === 'https://example.com/e')).toBe(false);
    expect(result.some((s) => s.url === 'https://example.com/b')).toBe(false);
    expect(result.some((s) => s.url === 'https://example.com/c')).toBe(false);
    expect(deps.fetchAndExtract).toHaveBeenCalledTimes(1);
  });

  it('filters out predictions with negative confidence', async () => {
    const negPredictions: Prediction[] = [
      { url: 'https://example.com/pos', title: 'Positive', confidence: 0.8 },
      { url: 'https://example.com/neg', title: 'Negative', confidence: -0.5 },
    ];

    const result = await preSummarizer.preSummarize(negPredictions);

    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://example.com/pos');
  });

  it('rate-limits to top 1 prediction', async () => {
    const result = await preSummarizer.preSummarize(predictions);

    expect(result).toHaveLength(1);
    expect(result.map((s) => s.url)).toEqual([
      'https://example.com/a',
    ]);
    expect(deps.fetchAndExtract).toHaveBeenCalledTimes(1);
  });

  it('handles fetch failure gracefully and skips that prediction', async () => {
    deps.fetchAndExtract = mock(async (url: string) => {
      if (url === 'https://example.com/b') {
        throw new Error('network failure');
      }
      return `# ${url}`;
    });
    preSummarizer = new PreSummarizer(deps);

    const result = await preSummarizer.preSummarize([
      predictions[0]!,
      predictions[1]!,
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]!.url).toBe('https://example.com/a');
  });
});

describe('UpNextBubbleController', () => {
  let deps: BubbleDeps;
  let controller: ReturnType<typeof createUpNextBubbleController>;

  const predA: Prediction = {
    url: 'https://example.com/a',
    title: 'Article A',
    confidence: 0.9,
  };
  const predB: Prediction = {
    url: 'https://example.com/b',
    title: 'Article B',
    confidence: 0.7,
  };

  beforeEach(() => {
    deps = {
      onNavigate: mock((_url: string) => {}),
      onDismiss: mock((_prediction: Prediction) => {}),
    };
    controller = createUpNextBubbleController(deps);
  });

  function state(): BubbleState {
    return controller.getState();
  }

  it('initial state: not visible, empty items', () => {
    expect(state()).toEqual({
      visible: false,
      items: [],
      dismissed: false,
    });
  });

  it('show sets visible=true with items', () => {
    const items: BubbleItem[] = [
      { prediction: predA, summary: 'Summary A' },
      { prediction: predB, summary: 'Summary B' },
    ];
    controller.show(items);

    expect(state().visible).toBe(true);
    expect(state().items).toHaveLength(2);
    expect(state().items[0]!.prediction.url).toBe('https://example.com/a');
    expect(state().items[1]!.summary).toBe('Summary B');
  });

  it('show with single item works correctly', () => {
    controller.show([{ prediction: predA, summary: 'Summary A' }]);

    expect(state().visible).toBe(true);
    expect(state().items).toHaveLength(1);
  });

  it('navigate(url) calls onNavigate with correct URL', () => {
    controller.show([
      { prediction: predA, summary: 'Summary A' },
      { prediction: predB, summary: 'Summary B' },
    ]);

    controller.navigate('https://example.com/b');

    expect(deps.onNavigate).toHaveBeenCalledTimes(1);
    expect(deps.onNavigate).toHaveBeenCalledWith('https://example.com/b');
  });

  it('navigate(url) with unknown URL is no-op', () => {
    controller.show([{ prediction: predA, summary: 'Summary A' }]);

    controller.navigate('https://example.com/unknown');

    expect(deps.onNavigate).not.toHaveBeenCalled();
  });

  it('dismiss(url) calls onDismiss with matching prediction and removes item', () => {
    controller.show([
      { prediction: predA, summary: 'Summary A' },
      { prediction: predB, summary: 'Summary B' },
    ]);

    controller.dismiss('https://example.com/a');

    expect(deps.onDismiss).toHaveBeenCalledTimes(1);
    expect(deps.onDismiss).toHaveBeenCalledWith(predA);
    expect(state().items).toHaveLength(1);
    expect(state().items[0]!.prediction.url).toBe('https://example.com/b');
    expect(state().visible).toBe(true);
  });

  it('dismiss last item hides bubble and sets dismissed', () => {
    controller.show([{ prediction: predA, summary: 'Summary A' }]);

    controller.dismiss('https://example.com/a');

    expect(state().visible).toBe(false);
    expect(state().dismissed).toBe(true);
    expect(state().items).toHaveLength(0);
  });

  it('dismiss(url) on already-dismissed URL is no-op', () => {
    controller.show([{ prediction: predA, summary: 'Summary A' }]);
    controller.dismiss('https://example.com/a');

    controller.dismiss('https://example.com/a');

    expect(deps.onDismiss).toHaveBeenCalledTimes(1);
  });

  it('show after all dismissed stays hidden until reset', () => {
    controller.show([{ prediction: predA, summary: 'Summary A' }]);
    controller.dismiss('https://example.com/a');

    controller.show([{ prediction: predB, summary: 'Summary B' }]);

    expect(state().visible).toBe(false);
    expect(state().items).toHaveLength(0);
  });

  it('reset clears dismissed state for new page', () => {
    controller.show([{ prediction: predA, summary: 'Summary A' }]);
    controller.dismiss('https://example.com/a');

    controller.reset();
    controller.show([{ prediction: predB, summary: 'Summary B' }]);

    expect(state().visible).toBe(true);
    expect(state().items).toHaveLength(1);
    expect(state().items[0]!.prediction.url).toBe('https://example.com/b');
  });

  it('accepts items without summary', () => {
    const items: BubbleItem[] = [
      { prediction: predA, summary: 'Summary A' },
      { prediction: predB },
    ];
    controller.show(items);

    expect(state().visible).toBe(true);
    expect(state().items).toHaveLength(2);
    expect(state().items[0]!.summary).toBe('Summary A');
    expect(state().items[1]!.summary).toBeUndefined();
  });
});

function installDom(html: string): void {
  const { window } = parseHTML(`<!doctype html><html><head><title>Current Page</title></head><body>${html}</body></html>`);
  Object.defineProperty(window, 'location', {
    value: {
      href: 'https://example.com/current',
      assign: (_url: string) => {},
    },
    configurable: true,
  });
  Object.assign(globalThis, {
    window,
    document: window.document,
    Node: window.Node,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    HTMLAnchorElement: window.HTMLAnchorElement,
    IntersectionObserver: class {
      observe(): void {}
      disconnect(): void {}
      unobserve(): void {}
    },
  });
}

async function flushMicrotasks(turns = 4): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('predictive-preload mount/unmount wiring', () => {
  let moduleUnderTest: (typeof import('./index.ts'))['default'];
  let container: HTMLDivElement;

  beforeEach(async () => {
    sendMessageStub.mockReset();
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return { content: 'Real page content here' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
          ]);
        }
        return 'Two-sentence preview for next one.';
      }
      return '[]';
    });

    installDom(`
      <main>
        <a href="https://example.com/next-1">Next one</a>
        <a href="https://example.com/next-2">Next two</a>
      </main>
      <section>Productivity focus planning productivity ai roadmap planning</section>
    `);

    container = document.createElement('div');
    document.body.appendChild(container);

    ({ default: moduleUnderTest } = await import('./index.ts'));
    moduleUnderTest.unmount();
  });

  it('mount runs prediction pipeline and shows up-next bubble', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    expect(bubble).not.toBeNull();
    expect(bubble?.style.display).toBe('block');

    const items = bubble?.querySelectorAll('[data-role="up-next-item"]');
    expect(items?.length).toBe(1);

    const title = items?.[0]?.querySelector('[data-role="item-title"]');
    const summary = items?.[0]?.querySelector('[data-role="item-summary"]');
    expect(title?.textContent).toBe('Next one');
    expect(summary?.textContent).toBe('Two-sentence preview for next one.');
  });

  it('mount handles markdown-fenced JSON prediction from LLM', async () => {
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return { content: 'Real page content here' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return '```json\n' +
            JSON.stringify([
              { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
            ]) +
            '\n```';
        }
        return 'Two-sentence preview for next one.';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    expect(bubble).not.toBeNull();
    expect(bubble?.style.display).toBe('block');

    const items = bubble?.querySelectorAll('[data-role="up-next-item"]');
    expect(items?.length).toBe(1);

    const title = items?.[0]?.querySelector('[data-role="item-title"]');
    const summary = items?.[0]?.querySelector('[data-role="item-summary"]');
    expect(title?.textContent).toBe('Next one');
    expect(summary?.textContent).toBe('Two-sentence preview for next one.');
  });

  it('wires LLM sendMessage dependencies with predictive-preload payloads', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const predictionCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('prediction'),
    );
    expect(predictionCall).toBeDefined();

    const fetchCall = calls.find((c) => c[0] === 'fetchPageViaTab');
    expect(fetchCall).toBeDefined();
    expect(fetchCall![1]).toEqual(expect.objectContaining({ url: 'https://example.com/next-1' }));

    const summaryCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('Summarize'),
    );
    expect(summaryCall).toBeDefined();

    const predictionPayload = predictionCall![1] as {
      messages: Array<{ role: string; content: string }>;
      featureId: string;
    };
    expect(predictionPayload.featureId).toBe('predictive-preload');
    const predictionUserMessage = predictionPayload.messages.find((message) => message.role === 'user');
    const predictionUserContext = JSON.parse(predictionUserMessage?.content ?? '{}') as {
      url: string;
      title: string;
      links: Array<{ url: string; text: string }>;
      topics: string[];
      topicPreferences: Record<string, number>;
    };
    expect(predictionUserContext.url).toBe(window.location.href);
    expect(predictionUserContext.title).toBe('Current Page');
    expect(predictionUserContext.links).toEqual([
      { url: 'https://example.com/next-1', text: 'Next one' },
      { url: 'https://example.com/next-2', text: 'Next two' },
    ]);
    expect(predictionUserContext.topics.length).toBeGreaterThan(0);
    expect(predictionUserContext.topicPreferences).toEqual({ productivity: 0.8, ai: 1.2 });

    const summaryPayload = summaryCall![1] as {
      messages: Array<{ role: string; content: string }>;
      featureId: string;
    };
    const summaryUserMessage = summaryPayload.messages.find((message) => message.role === 'user');
    expect(summaryUserMessage?.content).toBe('Real page content here');
  });

  it('silently catches pipeline errors and keeps page stable', async () => {
    sendMessageStub.mockImplementation(async (type: string) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'requestCompletion') throw new Error('llm unavailable');
      return '[]';
    });

    expect(() => moduleUnderTest.mount(container)).not.toThrow();
    await flushMicrotasks(8);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    expect(bubble).not.toBeNull();
    expect(bubble?.style.display).toBe('none');
  });

  it('mount with ExtractionPlan uses primaryLinkSelector for link extraction', async () => {
    installDom(`
      <main>
        <a href="https://example.com/primary-1" class="story-link">Primary one</a>
        <a href="https://example.com/nav-1">Nav link</a>
        <a href="https://example.com/primary-2" class="story-link">Primary two</a>
        <a href="https://example.com/footer-1">Footer link</a>
      </main>
    `);

    container = document.createElement('div');
    document.body.appendChild(container);
    ({ default: moduleUnderTest } = await import('./index.ts'));
    moduleUnderTest.unmount();

    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return { content: 'Page content for primary one' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/primary-1', title: 'Primary one', confidence: 0.9 },
          ]);
        }
        return 'Preview for primary one.';
      }
      return '[]';
    });

    const plan = {
      version: 1,
      domain: 'example.com',
      selectors: {},
      transforms: [],
      contentSelector: 'body',
      stripSelectors: [],
      primaryLinkSelector: '.story-link',
    };

    moduleUnderTest.mount(container, plan);
    await flushMicrotasks(8);

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const predictionCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('prediction'),
    );
    const predPayload = predictionCall![1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = predPayload.messages.find((m) => m.role === 'user');
    const context = JSON.parse(userMessage?.content ?? '{}') as {
      links: Array<{ url: string; text: string }>;
    };

    expect(context.links).toEqual([
      { url: 'https://example.com/primary-1', text: 'Primary one' },
      { url: 'https://example.com/primary-2', text: 'Primary two' },
    ]);
  });

  it('mount without plan falls back to all a[href] links', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const predictionCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('prediction'),
    );
    const predPayload = predictionCall![1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = predPayload.messages.find((m) => m.role === 'user');
    const context = JSON.parse(userMessage?.content ?? '{}') as {
      links: Array<{ url: string; text: string }>;
    };

    expect(context.links).toEqual([
      { url: 'https://example.com/next-1', text: 'Next one' },
      { url: 'https://example.com/next-2', text: 'Next two' },
    ]);
  });

  it('unmount resets runtime refs by clearing cache for remount', async () => {
    let summaryCallCount = 0;
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return { content: 'Page content for summarization test' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.92 },
          ]);
        }
        summaryCallCount++;
        return summaryCallCount === 1 ? 'First summary' : 'Second summary';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(16);
    moduleUnderTest.unmount();

    moduleUnderTest.mount(container);
    await flushMicrotasks(16);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    const items = bubble?.querySelectorAll('[data-role="up-next-item"]');
    const summary = items?.[0]?.querySelector('[data-role="item-summary"]');

    expect(summary?.textContent).toBe('Second summary');
  });

  it('preferences are fetched and included in LLM prediction prompt', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    expect(calls[0]![0]).toBe('getTopicPreferences');

    const predictionCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('prediction'),
    );
    const predPayload = predictionCall![1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = predPayload.messages.find((m) => m.role === 'user');
    const context = JSON.parse(userMessage?.content ?? '{}') as {
      topicPreferences: Record<string, number>;
    };
    expect(context.topicPreferences).toEqual({ productivity: 0.8, ai: 1.2 });
  });

  it('graceful degradation when preferences fail', async () => {
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') throw new Error('preferences unavailable');
      if (type === 'fetchPageViaTab') return { content: 'Real page content here' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
          ]);
        }
        return 'Summary without preferences.';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    expect(bubble?.style.display).toBe('block');

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const predictionCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('prediction'),
    );
    const predPayload = predictionCall![1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = predPayload.messages.find((m) => m.role === 'user');
    const context = JSON.parse(userMessage?.content ?? '{}') as {
      topicPreferences?: Record<string, number>;
    };
    expect(context.topicPreferences).toBeUndefined();
  });

  it('fetchPageViaTab used for pre-summarization', async () => {
    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const fetchCall = calls.find((c) => c[0] === 'fetchPageViaTab');
    expect(fetchCall).toBeDefined();
    expect(fetchCall![1]).toEqual(expect.objectContaining({ url: 'https://example.com/next-1' }));

    const summaryCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('Summarize'),
    );
    expect(summaryCall).toBeDefined();
    const summaryPayload = summaryCall![1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = summaryPayload.messages.find((m) => m.role === 'user');
    expect(userMessage?.content).toBe('Real page content here');
  });

  it('renders multiple predictions as stacked items', async () => {
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return { content: 'Real page content here' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
            { url: 'https://example.com/next-2', title: 'Next two', confidence: 0.82 },
            { url: 'https://example.com/next-3', title: 'Next three', confidence: 0.73 },
          ]);
        }
        return 'Summary for page.';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as HTMLDivElement | null;
    expect(bubble?.style.display).toBe('block');

    const items = bubble?.querySelectorAll('[data-role="up-next-item"]');
    expect(items?.length).toBe(3);

    const titles = Array.from(items ?? []).map((el) => el.querySelector('[data-role="item-title"]')?.textContent);
    expect(titles).toEqual(['Next one', 'Next two', 'Next three']);

    const summaries = Array.from(items ?? []).map((el) => el.querySelector('[data-role="item-summary"]')?.textContent);
    expect(summaries).toEqual(['Summary for page.', 'Summary for page.', 'Summary for page.']);

    for (const item of Array.from(items ?? [])) {
      expect(item.querySelector('[data-role="item-open"]')).not.toBeNull();
      expect(item.querySelector('[data-role="item-dismiss"]')).not.toBeNull();
    }
  });

  it('per-item open button sends openBackgroundTab and bufferEngagementEvent', async () => {
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return { content: 'Real page content here' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
            { url: 'https://example.com/next-2', title: 'Next two', confidence: 0.82 },
          ]);
        }
        return 'Summary for page.';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    sendMessageStub.mockClear();

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as HTMLDivElement;
    const items = bubble.querySelectorAll('[data-role="up-next-item"]');
    const secondOpenBtn = items[1]?.querySelector('[data-role="item-open"]') as HTMLButtonElement;
    secondOpenBtn.click();

    await flushMicrotasks(4);

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const openTabCall = calls.find((c) => c[0] === 'openBackgroundTab');
    expect(openTabCall).toBeDefined();
    expect(openTabCall![1]).toEqual(expect.objectContaining({ url: 'https://example.com/next-2' }));

    const engagementCall = calls.find((c) => c[0] === 'bufferEngagementEvent');
    expect(engagementCall).toBeDefined();
    expect(engagementCall![1]).toEqual(expect.objectContaining({ type: 'positive', url: 'https://example.com/next-2' }));
  });

  it('per-item dismiss button sends bounce signal and removes item from bubble', async () => {
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return { content: 'Real page content here' };
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
            { url: 'https://example.com/next-2', title: 'Next two', confidence: 0.82 },
          ]);
        }
        return 'Summary for page.';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    sendMessageStub.mockClear();

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as HTMLDivElement;
    const firstDismissBtn = bubble.querySelectorAll('[data-role="up-next-item"]')[0]
      ?.querySelector('[data-role="item-dismiss"]') as HTMLButtonElement;
    firstDismissBtn.click();

    await flushMicrotasks(4);

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const signalCall = calls.find((c) => c[0] === 'reportSignal');
    expect(signalCall).toBeDefined();
    const signal = signalCall![1] as { type: string; url: string };
    expect(signal.type).toBe('bounce');
    expect(signal.url).toBe('https://example.com/next-1');

    const remainingItems = bubble.querySelectorAll('[data-role="up-next-item"]');
    expect(remainingItems.length).toBe(1);
    expect(remainingItems[0]?.querySelector('[data-role="item-title"]')?.textContent).toBe('Next two');
  });

  it('URL-based matching filters predictions when summarization fails for one', async () => {
    const contentA = 'Full page content for prediction A with enough length';
    const contentB = 'Full page content for prediction B with enough length';
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') {
        const p = payload as { url: string };
        if (p.url === 'https://example.com/next-1') return { content: contentA };
        return { content: contentB };
      }
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
            { url: 'https://example.com/next-2', title: 'Next two', confidence: 0.82 },
          ]);
        }
        const user = p.messages.find((m) => m.role === 'user');
        if (user?.content === contentA) {
          throw new Error('summarization failed for A');
        }
        return 'Summary for next two.';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as HTMLDivElement | null;
    expect(bubble?.style.display).toBe('block');

    const items = bubble?.querySelectorAll('[data-role="up-next-item"]');
    expect(items?.length).toBe(1);

    const title = items?.[0]?.querySelector('[data-role="item-title"]');
    expect(title?.textContent).toBe('Next two');

    const summary = items?.[0]?.querySelector('[data-role="item-summary"]');
    expect(summary?.textContent).toBe('Summary for next two.');
  });

  it('falls back to URL-based summary when fetch returns null', async () => {
    sendMessageStub.mockImplementation(async (type: string, payload?: unknown) => {
      if (type === 'getTopicPreferences') return { productivity: 0.8, ai: 1.2 };
      if (type === 'fetchPageViaTab') return null;
      if (type === 'requestCompletion') {
        const p = payload as { messages: Array<{ role: string; content: string }> };
        const sys = p.messages.find((m) => m.role === 'system');
        if (sys?.content.includes('prediction')) {
          return JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
          ]);
        }
        return 'URL-based summary fallback.';
      }
      return '[]';
    });

    moduleUnderTest.mount(container);
    await flushMicrotasks(8);

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    expect(bubble?.style.display).toBe('block');

    const calls = sendMessageStub.mock.calls as Array<[string, unknown]>;
    const summaryCall = calls.find(
      (c) => c[0] === 'requestCompletion' && JSON.stringify(c[1]).includes('Summarize'),
    );
    expect(summaryCall).toBeDefined();
    const summaryPayload = summaryCall![1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = summaryPayload.messages.find((m) => m.role === 'user');
    expect(userMessage?.content).toBe('https://example.com/next-1');
  });
});
