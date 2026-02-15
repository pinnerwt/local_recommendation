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
} from './up-next-bubble.ts';

const sendMessageStub = mock(async (_type: string, _payload?: unknown) => '[]');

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
      getHistory: mock(async () => []),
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
});

describe('PreSummarizer', () => {
  let deps: SummarizerDeps;
  let preSummarizer: PreSummarizer;

  const predictions: Prediction[] = [
    { url: 'https://example.com/a', title: 'A', confidence: 0.95 },
    { url: 'https://example.com/b', title: 'B', confidence: 0.85 },
    { url: 'https://example.com/c', title: 'C', confidence: 0.75 },
    { url: 'https://example.com/d', title: 'D', confidence: 0.65 },
    { url: 'https://example.com/e', title: 'E', confidence: 0.55 },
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

  it('only summarizes predictions with confidence > 0.6', async () => {
    const result = await preSummarizer.preSummarize(predictions);

    expect(result.some((s) => s.url === 'https://example.com/e')).toBe(false);
    expect(deps.fetchAndExtract).toHaveBeenCalledTimes(3);
  });

  it('rate-limits to top 3 predictions', async () => {
    const result = await preSummarizer.preSummarize(predictions);

    expect(result).toHaveLength(3);
    expect(result.map((s) => s.url)).toEqual([
      'https://example.com/a',
      'https://example.com/b',
      'https://example.com/c',
    ]);
    expect(deps.fetchAndExtract).toHaveBeenCalledTimes(3);
  });

  it('handles fetch failure gracefully and skips that prediction', async () => {
    deps.fetchAndExtract = mock(async (url: string) => {
      if (url === 'https://example.com/a') {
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
    expect(result[0]!.url).toBe('https://example.com/b');
  });
});

describe('UpNextBubbleController', () => {
  let deps: BubbleDeps;
  let controller: ReturnType<typeof createUpNextBubbleController>;

  const prediction: Prediction = {
    url: 'https://example.com/next',
    title: 'Next article',
    confidence: 0.82,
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

  it('initial state: not visible, no prediction', () => {
    expect(state()).toEqual({
      visible: false,
      prediction: null,
      summary: null,
      dismissed: false,
    });
  });

  it('show sets visible=true with prediction and summary', () => {
    controller.show(prediction, 'Quick summary');

    expect(state()).toEqual({
      visible: true,
      prediction,
      summary: 'Quick summary',
      dismissed: false,
    });
  });

  it('navigate calls onNavigate with prediction URL', () => {
    controller.show(prediction, 'Quick summary');

    controller.navigate();

    expect(deps.onNavigate).toHaveBeenCalledTimes(1);
    expect(deps.onNavigate).toHaveBeenCalledWith('https://example.com/next');
  });

  it('dismiss sets dismissed=true and calls onDismiss with prediction', () => {
    controller.show(prediction, 'Quick summary');

    controller.dismiss();

    expect(state().dismissed).toBe(true);
    expect(state().visible).toBe(false);
    expect(deps.onDismiss).toHaveBeenCalledTimes(1);
    expect(deps.onDismiss).toHaveBeenCalledWith(prediction);
  });

  it('cannot show after dismissed and stays hidden', () => {
    controller.show(prediction, 'Quick summary');
    controller.dismiss();

    controller.show(prediction, 'Another summary');

    expect(state().visible).toBe(false);
    expect(state().summary).toBe(null);
  });

  it('reset clears dismissed state for new page', () => {
    controller.show(prediction, 'Quick summary');
    controller.dismiss();

    controller.reset();
    controller.show(prediction, 'New page summary');

    expect(state()).toEqual({
      visible: true,
      prediction,
      summary: 'New page summary',
      dismissed: false,
    });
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
    sendMessageStub.mockResolvedValue('[]');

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
    sendMessageStub
      .mockResolvedValueOnce(
        JSON.stringify([
          { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
        ]),
      )
      .mockResolvedValueOnce('Two-sentence preview for next one.');

    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    expect(bubble).not.toBeNull();
    expect(bubble?.style.display).toBe('block');

    const title = bubble?.querySelector('[data-role="up-next-title"]');
    const summary = bubble?.querySelector('[data-role="up-next-summary"]');

    expect(title?.textContent).toBe('Next one');
    expect(summary?.textContent).toBe('Two-sentence preview for next one.');
  });

  it('mount handles markdown-fenced JSON prediction from LLM', async () => {
    sendMessageStub
      .mockResolvedValueOnce(
        '```json\n' +
          JSON.stringify([
            { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
          ]) +
          '\n```',
      )
      .mockResolvedValueOnce('Two-sentence preview for next one.');

    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    expect(bubble).not.toBeNull();
    expect(bubble?.style.display).toBe('block');

    const title = bubble?.querySelector('[data-role="up-next-title"]');
    const summary = bubble?.querySelector('[data-role="up-next-summary"]');

    expect(title?.textContent).toBe('Next one');
    expect(summary?.textContent).toBe('Two-sentence preview for next one.');
  });

  it('wires LLM sendMessage dependencies with predictive-preload payloads', async () => {
    sendMessageStub
      .mockResolvedValueOnce(
        JSON.stringify([
          { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.88 },
        ]),
      )
      .mockResolvedValueOnce('A short destination preview.');

    moduleUnderTest.mount(container);
    await flushMicrotasks();

    expect(sendMessageStub).toHaveBeenCalledTimes(2);
    expect(sendMessageStub).toHaveBeenNthCalledWith(
      1,
      'requestCompletion',
      expect.objectContaining({ featureId: 'predictive-preload' }),
    );
    expect(sendMessageStub).toHaveBeenNthCalledWith(
      2,
      'requestCompletion',
      expect.objectContaining({ featureId: 'predictive-preload' }),
    );

    const firstPayload = sendMessageStub.mock.calls[0]?.[1] as {
      messages: Array<{ role: string; content: string }>;
      featureId: string;
    };
    const firstUserMessage = firstPayload.messages.find((message) => message.role === 'user');
    const firstUserContext = JSON.parse(firstUserMessage?.content ?? '{}') as {
      url: string;
      title: string;
      links: Array<{ url: string; text: string }>;
      topics: string[];
    };
    expect(firstUserContext.url).toBe(window.location.href);
    expect(firstUserContext.title).toBe('Current Page');
    expect(firstUserContext.links).toEqual([
      { url: 'https://example.com/next-1', text: 'Next one' },
      { url: 'https://example.com/next-2', text: 'Next two' },
    ]);
    expect(firstUserContext.topics.length).toBeGreaterThan(0);

    const secondPayload = sendMessageStub.mock.calls[1]?.[1] as {
      messages: Array<{ role: string; content: string }>;
      featureId: string;
    };
    const secondUserMessage = secondPayload.messages.find((message) => message.role === 'user');
    expect(secondUserMessage?.content).toBe('https://example.com/next-1');
  });

  it('silently catches pipeline errors and keeps page stable', async () => {
    sendMessageStub.mockRejectedValueOnce(new Error('llm unavailable'));

    expect(() => moduleUnderTest.mount(container)).not.toThrow();
    await flushMicrotasks();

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

    sendMessageStub.mockResolvedValueOnce(
      JSON.stringify([
        { url: 'https://example.com/primary-1', title: 'Primary one', confidence: 0.9 },
      ]),
    ).mockResolvedValueOnce('Preview for primary one.');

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
    await flushMicrotasks();

    const firstPayload = sendMessageStub.mock.calls[0]?.[1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = firstPayload.messages.find((m) => m.role === 'user');
    const context = JSON.parse(userMessage?.content ?? '{}') as {
      links: Array<{ url: string; text: string }>;
    };

    expect(context.links).toEqual([
      { url: 'https://example.com/primary-1', text: 'Primary one' },
      { url: 'https://example.com/primary-2', text: 'Primary two' },
    ]);
  });

  it('mount without plan falls back to all a[href] links', async () => {
    sendMessageStub
      .mockResolvedValueOnce(
        JSON.stringify([
          { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.91 },
        ]),
      )
      .mockResolvedValueOnce('Preview.');

    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const firstPayload = sendMessageStub.mock.calls[0]?.[1] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userMessage = firstPayload.messages.find((m) => m.role === 'user');
    const context = JSON.parse(userMessage?.content ?? '{}') as {
      links: Array<{ url: string; text: string }>;
    };

    expect(context.links).toEqual([
      { url: 'https://example.com/next-1', text: 'Next one' },
      { url: 'https://example.com/next-2', text: 'Next two' },
    ]);
  });

  it('unmount resets runtime refs by clearing cache for remount', async () => {
    sendMessageStub
      .mockResolvedValueOnce(
        JSON.stringify([
          { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.92 },
        ]),
      )
      .mockResolvedValueOnce('First summary')
      .mockResolvedValueOnce(
        JSON.stringify([
          { url: 'https://example.com/next-1', title: 'Next one', confidence: 0.92 },
        ]),
      )
      .mockResolvedValueOnce('Second summary');

    moduleUnderTest.mount(container);
    await flushMicrotasks();
    moduleUnderTest.unmount();

    moduleUnderTest.mount(container);
    await flushMicrotasks();

    const bubble = container.querySelector('[data-predictive-preload-bubble="true"]') as
      | HTMLDivElement
      | null;
    const summary = bubble?.querySelector('[data-role="up-next-summary"]');

    expect(sendMessageStub).toHaveBeenCalledTimes(4);
    expect(summary?.textContent).toBe('Second summary');
  });
});
