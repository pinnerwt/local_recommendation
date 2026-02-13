import '../../test-utils/setup.ts';
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { parseHTML } from 'linkedom';
import type { SearchQuery } from './query-detector.ts';
import type { SourceContent, SummarizedResult, SummarizerDeps } from './summarizer.ts';

const detectSearchQueryStub = mock((_url: string): SearchQuery | null => null);
const sendMessageStub = mock(
  async (_type: string, payload?: { messages?: Array<{ content: string }> }) => {
    const systemPrompt = payload?.messages?.[0]?.content ?? '';
    if (systemPrompt.includes('search result summarizer')) {
      return JSON.stringify({ bullets: [], sources: [] });
    }

    return 'Extracted content';
  },
);
const summarizeQueryStub = mock(
  async (_query: string, _deps: SummarizerDeps): Promise<SummarizedResult> => ({
    bullets: [],
    sources: [],
  }),
);

mock.module('./query-detector.ts', () => ({
  detectSearchQuery: detectSearchQueryStub,
}));

mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageStub,
}));

mock.module('./summarizer.ts', () => ({
  summarizeQuery: summarizeQueryStub,
}));

function installDom(html: string): Document {
  const { window } = parseHTML(`<!doctype html><html><body>${html}</body></html>`);
  if (!('location' in window) || !window.location) {
    Object.defineProperty(window, 'location', {
      value: { href: 'https://www.google.com/search?q=deep+work' },
      writable: true,
      configurable: true,
    });
  }

  Object.assign(globalThis, {
    window,
    document: window.document,
    Node: window.Node,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    MutationObserver: window.MutationObserver,
  });
  return window.document;
}

async function flushMicrotasks(turns = 4): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }

  await new Promise((resolve) => setTimeout(resolve, 0));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('web-summaries mount wiring', () => {
  let moduleUnderTest: typeof import('./index.ts').default;
  let extractSearchResults: typeof import('./index.ts').extractSearchResults;

  beforeEach(async () => {
    detectSearchQueryStub.mockClear();
    sendMessageStub.mockClear();
    summarizeQueryStub.mockClear();

    installDom('');
    ({ default: moduleUnderTest, extractSearchResults } = await import('./index.ts'));
    moduleUnderTest.unmount();
  });

  afterEach(() => {
    moduleUnderTest.unmount();
  });

  it('extractSearchResults() extracts Google links with h3 titles', () => {
    installDom(`
      <a href="https://alpha.dev"><h3>Alpha Result</h3></a>
      <a href="https://beta.dev"><h3>Beta Result</h3></a>
      <a href="/search?q=ignore"><h3>Ignored</h3></a>
    `);

    expect(extractSearchResults()).toEqual([
      { url: 'https://alpha.dev', title: 'Alpha Result' },
      { url: 'https://beta.dev', title: 'Beta Result' },
    ]);
  });

  it('extractSearchResults() falls back to Bing and DuckDuckGo selectors', () => {
    installDom(`
      <div class="b_algo"><a href="https://bing.dev/a"> Bing A </a></div>
      <div class="b_algo"><a href="https://bing.dev/b">Bing B</a></div>
    `);

    expect(extractSearchResults()).toEqual([
      { url: 'https://bing.dev/a', title: 'Bing A' },
      { url: 'https://bing.dev/b', title: 'Bing B' },
    ]);

    installDom(`
      <a class="result__a" href="https://ddg.dev/1">DDG One</a>
      <a class="result__a" href="https://ddg.dev/2"> DDG Two </a>
    `);

    expect(extractSearchResults()).toEqual([
      { url: 'https://ddg.dev/1', title: 'DDG One' },
      { url: 'https://ddg.dev/2', title: 'DDG Two' },
    ]);
  });

  it('clicking View Summary calls summarizeQuery with query and wired deps', async () => {
    installDom('<a href="https://source.dev"><h3>Source</h3></a>');
    detectSearchQueryStub.mockReturnValue({
      engine: 'google',
      query: 'deep work',
      url: 'https://www.google.com/search?q=deep+work',
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    moduleUnderTest.mount(container);

    const action = container.querySelector('button');
    expect(action).not.toBeNull();
    action?.dispatchEvent(new window.Event('click', { bubbles: true }));
    await flushMicrotasks();

    expect(summarizeQueryStub).toHaveBeenCalledTimes(1);
    const call = summarizeQueryStub.mock.calls[0];
    expect(call?.[0]).toBe('deep work');

    const deps = call?.[1] as SummarizerDeps;
    expect(typeof deps.fetchResults).toBe('function');
    expect(typeof deps.extractContent).toBe('function');
    expect(typeof deps.llmSummarize).toBe('function');

    const fetchedResults = await deps.fetchResults('ignored');
    expect(fetchedResults).toEqual([{ url: 'https://source.dev', title: 'Source' }]);

    const extractedContent = await deps.extractContent('https://source.dev/');
    expect(extractedContent).toBe('Extracted content');
    expect(sendMessageStub).toHaveBeenCalledWith(
      'requestCompletion',
      expect.objectContaining({ featureId: 'web-summaries' }),
    );

    sendMessageStub.mockResolvedValueOnce(
      JSON.stringify({
        bullets: [{ text: 'Point', citations: [1] }],
        sources: [{ index: 1, url: 'https://source.dev/', title: 'Source' }],
      }),
    );

    const llmSummary = await deps.llmSummarize('deep work', [
      { url: 'https://source.dev/', title: 'Source', content: 'Extracted content' },
    ] satisfies SourceContent[]);
    expect(llmSummary).toEqual({
      bullets: [{ text: 'Point', citations: [1] }],
      sources: [{ index: 1, url: 'https://source.dev/', title: 'Source' }],
    });
  });

  it('transitions loading to result after summarize resolves', async () => {
    detectSearchQueryStub.mockReturnValue({
      engine: 'google',
      query: 'deep work',
      url: 'https://www.google.com/search?q=deep+work',
    });

    const pending = deferred<SummarizedResult>();
    summarizeQueryStub.mockImplementationOnce(() => pending.promise);

    const container = document.createElement('div');
    document.body.appendChild(container);
    moduleUnderTest.mount(container);

    const action = container.querySelector('button') as HTMLButtonElement;
    const status = container.querySelector('p') as HTMLParagraphElement;
    action.dispatchEvent(new window.Event('click', { bubbles: true }));

    expect(status.textContent).toBe('Analyzing sources...');

    pending.resolve({
      bullets: [{ text: 'Answer', citations: [1] }],
      sources: [{ index: 1, url: 'https://source.dev', title: 'Source' }],
    });
    await flushMicrotasks();

    expect(status.textContent).toBe('Summary ready');
  });

  it('transitions loading to error after summarize rejects', async () => {
    detectSearchQueryStub.mockReturnValue({
      engine: 'google',
      query: 'deep work',
      url: 'https://www.google.com/search?q=deep+work',
    });

    const pending = deferred<SummarizedResult>();
    summarizeQueryStub.mockImplementationOnce(() => pending.promise);

    const container = document.createElement('div');
    document.body.appendChild(container);
    moduleUnderTest.mount(container);

    const action = container.querySelector('button') as HTMLButtonElement;
    const status = container.querySelector('p') as HTMLParagraphElement;
    action.dispatchEvent(new window.Event('click', { bubbles: true }));

    expect(status.textContent).toBe('Analyzing sources...');

    pending.reject(new Error('Summarization failed hard'));
    await flushMicrotasks();

    expect(status.textContent).toBe('Summarization failed hard');
  });
});
