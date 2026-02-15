import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { parseHTML } from 'linkedom';
import { detectSearchQuery } from './query-detector.ts';
import {
  summarizeQuery,
  type SummarizerDeps,
  type SummarizedResult,
} from './summarizer.ts';
import { LiveThread } from './live-thread.ts';

const sendMessageMock = mock(async (_type: string, _payload?: unknown) => '');
mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageMock,
}));

describe('detectSearchQuery', () => {
  it('detects Google search query and extracts term', () => {
    const result = detectSearchQuery(
      'https://www.google.com/search?q=web+algorithm&sourceid=chrome',
    );

    expect(result).toEqual({
      engine: 'google',
      query: 'web algorithm',
      url: 'https://www.google.com/search?q=web+algorithm&sourceid=chrome',
    });
  });

  it('detects Bing search query', () => {
    const result = detectSearchQuery('https://www.bing.com/search?q=focus+tools');

    expect(result).toEqual({
      engine: 'bing',
      query: 'focus tools',
      url: 'https://www.bing.com/search?q=focus+tools',
    });
  });

  it('detects DuckDuckGo search query', () => {
    const result = detectSearchQuery('https://duckduckgo.com/?q=deep+work&t=h_');

    expect(result).toEqual({
      engine: 'duckduckgo',
      query: 'deep work',
      url: 'https://duckduckgo.com/?q=deep+work&t=h_',
    });
  });

  it('returns null for non-search URLs', () => {
    expect(detectSearchQuery('https://github.com/')).toBeNull();
  });

  it('handles URL-encoded search terms', () => {
    const result = detectSearchQuery(
      'https://www.google.com/search?q=caf%C3%A9+%26+croissant',
    );

    expect(result?.query).toBe('café & croissant');
  });

  it('returns null for search engine homepage without query param', () => {
    expect(detectSearchQuery('https://www.google.com/')).toBeNull();
    expect(detectSearchQuery('https://www.bing.com/search')).toBeNull();
    expect(detectSearchQuery('https://duckduckgo.com/')).toBeNull();
  });
});

describe('summarizeQuery', () => {
  let fetchResults: ReturnType<typeof mock>;
  let extractContent: ReturnType<typeof mock>;
  let llmSummarize: ReturnType<typeof mock>;
  let deps: SummarizerDeps;

  const topSix = [
    { url: 'https://site.dev/1', title: 'One' },
    { url: 'https://site.dev/2', title: 'Two' },
    { url: 'https://site.dev/3', title: 'Three' },
    { url: 'https://site.dev/4', title: 'Four' },
    { url: 'https://site.dev/5', title: 'Five' },
    { url: 'https://site.dev/6', title: 'Six' },
  ];

  const summarized: SummarizedResult = {
    bullets: [
      { text: 'Key point from multiple sources.', citations: [1, 3] },
      { text: 'Second point with stronger consensus.', citations: [2, 4, 5] },
    ],
    sources: [
      { index: 1, url: 'https://site.dev/1', title: 'One' },
      { index: 2, url: 'https://site.dev/2', title: 'Two' },
      { index: 3, url: 'https://site.dev/3', title: 'Three' },
      { index: 4, url: 'https://site.dev/4', title: 'Four' },
      { index: 5, url: 'https://site.dev/5', title: 'Five' },
    ],
  };

  beforeEach(() => {
    fetchResults = mock(async () => topSix);
    extractContent = mock(async (url: string) => `# Content for ${url}`);
    llmSummarize = mock(async () => summarized);

    deps = {
      fetchResults,
      extractContent,
      llmSummarize,
    };
  });

  it('fetches and extracts content from top 5 results', async () => {
    await summarizeQuery('deep work', deps);

    expect(fetchResults).toHaveBeenCalledWith('deep work');
    expect(extractContent).toHaveBeenCalledTimes(5);
    expect(extractContent).toHaveBeenCalledWith('https://site.dev/1');
    expect(extractContent).toHaveBeenCalledWith('https://site.dev/5');
    expect(extractContent).not.toHaveBeenCalledWith('https://site.dev/6');
  });

  it('returns summarized bullets with citation references', async () => {
    const result = await summarizeQuery('deep work', deps);

    expect(result.bullets).toHaveLength(2);
    expect(result.bullets[0]).toEqual({
      text: 'Key point from multiple sources.',
      citations: [1, 3],
    });
  });

  it('sources list maps index to URL and title', async () => {
    const result = await summarizeQuery('deep work', deps);

    expect(result.sources).toEqual([
      { index: 1, url: 'https://site.dev/1', title: 'One' },
      { index: 2, url: 'https://site.dev/2', title: 'Two' },
      { index: 3, url: 'https://site.dev/3', title: 'Three' },
      { index: 4, url: 'https://site.dev/4', title: 'Four' },
      { index: 5, url: 'https://site.dev/5', title: 'Five' },
    ]);
  });

  it('handles extraction failure for one source and skips it', async () => {
    extractContent = mock(async (url: string) => {
      if (url === 'https://site.dev/3') {
        throw new Error('failed extraction');
      }

      return `# Content for ${url}`;
    });

    deps = {
      fetchResults,
      extractContent,
      llmSummarize,
    };

    await summarizeQuery('deep work', deps);

    const sourcesArg = llmSummarize.mock.calls[0]?.[1];
    expect(sourcesArg).toHaveLength(4);
    expect(
      sourcesArg?.some((source: { url: string }) => source.url === 'https://site.dev/3'),
    ).toBe(false);
  });

  it('passes query and all extracted source contents to LLM', async () => {
    await summarizeQuery('deep work', deps);

    expect(llmSummarize).toHaveBeenCalledTimes(1);
    const firstCall = llmSummarize.mock.calls[0];
    expect(firstCall?.[0]).toBe('deep work');
    expect(firstCall?.[1]).toEqual([
      {
        url: 'https://site.dev/1',
        title: 'One',
        content: '# Content for https://site.dev/1',
      },
      {
        url: 'https://site.dev/2',
        title: 'Two',
        content: '# Content for https://site.dev/2',
      },
      {
        url: 'https://site.dev/3',
        title: 'Three',
        content: '# Content for https://site.dev/3',
      },
      {
        url: 'https://site.dev/4',
        title: 'Four',
        content: '# Content for https://site.dev/4',
      },
      {
        url: 'https://site.dev/5',
        title: 'Five',
        content: '# Content for https://site.dev/5',
      },
    ]);
  });

  it('limits to top 5 results even when more are available', async () => {
    await summarizeQuery('deep work', deps);

    expect(extractContent).toHaveBeenCalledTimes(5);
    expect(llmSummarize.mock.calls[0]?.[1]).toHaveLength(5);
  });
});

describe('LiveThread', () => {
  let onStateChange: ReturnType<typeof mock>;
  let thread: LiveThread;

  const sampleResult: SummarizedResult = {
    bullets: [{ text: 'A concise point.', citations: [1] }],
    sources: [{ index: 1, url: 'https://site.dev/1', title: 'One' }],
  };

  beforeEach(() => {
    onStateChange = mock(() => {});
    thread = new LiveThread(onStateChange);
  });

  it('initial state is collapsed, not loading, and no result', () => {
    expect(thread.getState()).toEqual({
      expanded: false,
      loading: false,
      query: '',
      result: null,
      error: null,
    });
  });

  it('expand sets expanded=true', () => {
    thread.expand();
    expect(thread.getState().expanded).toBe(true);
  });

  it('collapse sets expanded=false', () => {
    thread.expand();
    thread.collapse();
    expect(thread.getState().expanded).toBe(false);
  });

  it('startLoading sets loading=true and stores query', () => {
    thread.startLoading('deep work');

    expect(thread.getState().loading).toBe(true);
    expect(thread.getState().query).toBe('deep work');
    expect(thread.getState().error).toBeNull();
  });

  it('setResult sets result and loading=false', () => {
    thread.startLoading('deep work');
    thread.setResult(sampleResult);

    expect(thread.getState().loading).toBe(false);
    expect(thread.getState().result).toEqual(sampleResult);
    expect(thread.getState().error).toBeNull();
  });

  it('setError sets error and loading=false', () => {
    thread.startLoading('deep work');
    thread.setError('LLM request failed');

    expect(thread.getState().loading).toBe(false);
    expect(thread.getState().error).toBe('LLM request failed');
  });

  it('appendBullet adds bullet incrementally and creates result when null', () => {
    thread.appendBullet({ text: 'First streaming bullet', citations: [2] });

    expect(thread.getState().result).toEqual({
      bullets: [{ text: 'First streaming bullet', citations: [2] }],
      sources: [],
    });

    thread.appendBullet({ text: 'Second streaming bullet', citations: [3, 4] });
    expect(thread.getState().result?.bullets).toHaveLength(2);
  });

  it('state changes trigger callback', () => {
    thread.expand();
    thread.startLoading('deep work');
    thread.setResult(sampleResult);

    expect(onStateChange).toHaveBeenCalledTimes(3);
    const latestState = onStateChange.mock.calls[2]?.[0];
    expect(latestState).toEqual(thread.getState());
  });
});

describe('web-summaries mount integration', () => {
  let moduleUnderTest: (typeof import('./index.ts'))['default'];

  function installDom(html: string, url: string): void {
    const { window } = parseHTML(
      `<!doctype html><html><head></head><body>${html}</body></html>`,
    );
    Object.defineProperty(window, 'location', {
      value: { href: url },
      configurable: true,
    });
    Object.assign(globalThis, {
      window,
      document: window.document,
      Node: window.Node,
      Element: window.Element,
      HTMLElement: window.HTMLElement,
    });
  }

  async function flushMicrotasks(turns = 6): Promise<void> {
    for (let i = 0; i < turns; i += 1) {
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  beforeEach(async () => {
    sendMessageMock.mockReset();
    sendMessageMock.mockResolvedValue('');
    ({ default: moduleUnderTest } = await import('./index.ts'));
    moduleUnderTest.unmount();
  });

  it('mount handles markdown-fenced JSON summary from LLM', async () => {
    const fencedSummary =
      '```json\n' +
      JSON.stringify({
        bullets: [{ text: 'Key finding from sources.', citations: [1, 2] }],
        sources: [
          { index: 1, url: 'https://site.dev/1', title: 'Result 1' },
          { index: 2, url: 'https://site.dev/2', title: 'Result 2' },
        ],
      }) +
      '\n```';

    sendMessageMock
      .mockResolvedValueOnce('Content about result 1')
      .mockResolvedValueOnce('Content about result 2')
      .mockResolvedValueOnce('Content about result 3')
      .mockResolvedValueOnce(fencedSummary);

    installDom(
      `<div id="ws-container"></div>
       <a class="result__a" href="https://site.dev/1">Result 1</a>
       <a class="result__a" href="https://site.dev/2">Result 2</a>
       <a class="result__a" href="https://site.dev/3">Result 3</a>`,
      'https://duckduckgo.com/?q=test+query',
    );

    const container = document.getElementById('ws-container') as HTMLDivElement;
    moduleUnderTest.mount(container);

    const button = container.querySelector('button') as HTMLButtonElement;
    expect(button).not.toBeNull();
    button.click();

    await flushMicrotasks();

    const status = container.querySelector('p') as HTMLParagraphElement;
    expect(status?.textContent).toBe('Summary ready');
  });
});
