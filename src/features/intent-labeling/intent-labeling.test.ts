import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { parseHTML } from 'linkedom';
import { isLinkHeavyPage } from './page-detector.ts';
import { getBadgeColor, getBadgeTooltip } from './badge-logic.ts';
import { scoreLinks, type ScoringDeps } from './scoring.ts';

const sendMessageMock = mock(async (_type: string, _data?: unknown): Promise<unknown> => {
  if (_type === 'scoreTopics') return 0;
  return '[]';
});

mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageMock,
}));

function makeLinks(count: number): Array<{ url: string; text: string }> {
  return Array.from({ length: count }, (_, index) => ({
    url: `https://example.com/${index + 1}`,
    text: `Link ${index + 1}`,
  }));
}

describe('page detector', () => {
  it('returns true for pages with >10 links', () => {
    expect(isLinkHeavyPage(11)).toBe(true);
  });

  it('returns false for pages with <=10 links', () => {
    expect(isLinkHeavyPage(10)).toBe(false);
  });

  it('returns false for 0 links', () => {
    expect(isLinkHeavyPage(0)).toBe(false);
  });
});

describe('badge logic', () => {
  it('green for score 0.5', () => {
    expect(getBadgeColor(0.5)).toBe('green');
  });

  it('green for score 0.8', () => {
    expect(getBadgeColor(0.8)).toBe('green');
  });

  it('yellow for score 0.2', () => {
    expect(getBadgeColor(0.2)).toBe('yellow');
  });

  it('yellow for score 0.49', () => {
    expect(getBadgeColor(0.49)).toBe('yellow');
  });

  it('null for score 0.19', () => {
    expect(getBadgeColor(0.19)).toBeNull();
  });

  it('null for score -0.5', () => {
    expect(getBadgeColor(-0.5)).toBeNull();
  });

  it('null for score 0', () => {
    expect(getBadgeColor(0)).toBeNull();
  });

  it('null for null score', () => {
    expect(getBadgeColor(null)).toBeNull();
  });

  it('tooltip shows High relevance for green score', () => {
    const tooltip = getBadgeTooltip(0.64, 'Matches current project context');
    expect(tooltip).toBe('High relevance - Matches current project context');
  });

  it('tooltip shows Moderate relevance for yellow score', () => {
    const tooltip = getBadgeTooltip(0.3, 'Partial topical overlap');
    expect(tooltip).toBe('Moderate relevance - Partial topical overlap');
  });
});

describe('batched scoring', () => {
  let deps: ScoringDeps;

  beforeEach(() => {
    deps = {
      scoreText: mock(async (_text: string) => 0.2),
      generateReasons: mock(async (links: Array<{ url: string; text: string; score: number }>) =>
        links.map((link) => ({
          url: link.url,
          reason: `Scored ${link.url}`,
        })),
      ),
      cacheGet: mock(async () => undefined),
      cachePut: mock(async () => {}),
    };
  });

  it('batches links in groups of 10-20', async () => {
    await scoreLinks(makeLinks(21), deps, { batchSize: 5 });

    expect(deps.scoreText).toHaveBeenCalledTimes(21);
    expect(deps.generateReasons).toHaveBeenCalledTimes(3);
    expect((deps.generateReasons as ReturnType<typeof mock>).mock.calls[0]?.[0]).toHaveLength(10);
    expect((deps.generateReasons as ReturnType<typeof mock>).mock.calls[1]?.[0]).toHaveLength(10);
    expect((deps.generateReasons as ReturnType<typeof mock>).mock.calls[2]?.[0]).toHaveLength(1);
  });

  it('returns cached score without LLM call', async () => {
    deps.cacheGet = mock(async () => ({ score: 0.93, reason: 'Cached reason' }));

    const result = await scoreLinks(makeLinks(1), deps);

    expect(result).toEqual([
      {
        url: 'https://example.com/1',
        score: 0.93,
        reason: 'Cached reason',
      },
    ]);
    expect(deps.scoreText).not.toHaveBeenCalled();
    expect(deps.generateReasons).not.toHaveBeenCalled();
    expect(deps.cachePut).not.toHaveBeenCalled();
  });

  it('caches newly scored links', async () => {
    const links = makeLinks(2);

    await scoreLinks(links, deps);

    expect(deps.cachePut).toHaveBeenCalledTimes(2);
    expect(deps.cachePut).toHaveBeenCalledWith(
      'https://example.com/1',
      0.2,
      'Scored https://example.com/1',
    );
    expect(deps.cachePut).toHaveBeenCalledWith(
      'https://example.com/2',
      0.2,
      'Scored https://example.com/2',
    );
  });

  it('handles mixed cache hits and misses (only sends uncached to LLM)', async () => {
    deps.cacheGet = mock(async (url: string) => {
      if (url.endsWith('/1')) {
        return { score: 0.91, reason: 'cached' };
      }
      return undefined;
    });

    const result = await scoreLinks(makeLinks(3), deps, { batchSize: 10 });

    expect(deps.scoreText).toHaveBeenCalledTimes(2);
    expect(deps.generateReasons).toHaveBeenCalledTimes(1);
    expect((deps.generateReasons as ReturnType<typeof mock>).mock.calls[0]?.[0]).toHaveLength(2);
    expect(result[0]).toEqual({
      url: 'https://example.com/1',
      score: 0.91,
      reason: 'cached',
    });
  });

  it('25 uncached links -> 2 batches', async () => {
    await scoreLinks(makeLinks(25), deps);

    expect(deps.scoreText).toHaveBeenCalledTimes(25);
    expect(deps.generateReasons).toHaveBeenCalledTimes(2);
    expect((deps.generateReasons as ReturnType<typeof mock>).mock.calls[0]?.[0]).toHaveLength(15);
    expect((deps.generateReasons as ReturnType<typeof mock>).mock.calls[1]?.[0]).toHaveLength(10);
  });
});

describe('intent labeling ExtractionPlan integration', () => {
  let intentLabelingModule: (typeof import('./index.ts'))['default'];

  beforeEach(async () => {
    if (typeof globalThis.document === 'undefined') {
      const { document: doc, window: win } = parseHTML('<!DOCTYPE html><html><body></body></html>');
      globalThis.document = doc as unknown as Document;
      globalThis.window = win as unknown as Window & typeof globalThis;
    }
    if (!intentLabelingModule) {
      ({ default: intentLabelingModule } = await import('./index.ts'));
    }
    sendMessageMock.mockReset();
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') return 0;
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return '[]';
    });
    intentLabelingModule.unmount();
  });

  it('uses plan.primaryLinkSelector for anchor selection when plan provided', async () => {
    const { document, window } = parseHTML(`<!DOCTYPE html><html><body>
      <main>
        <a href="https://example.com/story-1" class="story-link">Story 1</a>
        <a href="https://example.com/story-2" class="story-link">Story 2</a>
        <a href="https://example.com/nav-1">Nav link</a>
      </main>
      ${Array.from({ length: 9 }, (_, i) => `<a href="https://example.com/extra-${i + 3}" class="story-link">Story ${i + 3}</a>`).join('')}
    </body></html>`);
    Object.assign(globalThis, {
      document, window,
      HTMLAnchorElement: window.HTMLAnchorElement,
      HTMLElement: window.HTMLElement,
      Element: window.Element,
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

    intentLabelingModule.mount(document.body as unknown as HTMLElement, plan);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const badges = document.querySelectorAll('[data-intent-badge]');
    expect(badges.length).toBe(0);

    const navLink = document.querySelector('a[href="https://example.com/nav-1"]') as HTMLElement | null;
    const navHasBadge = navLink?.nextElementSibling?.hasAttribute('data-intent-badge') ?? false;
    expect(navHasBadge).toBe(false);
  });

  it('falls back to isMainContentLink when no plan provided', async () => {
    const { document, window } = parseHTML(`<!DOCTYPE html><html><body>
      <main>
        ${Array.from({ length: 11 }, (_, i) => `<a href="https://example.com/${i + 1}">Link ${i + 1}</a>`).join('')}
      </main>
      <footer>
        <a href="https://example.com/footer-1">Footer link</a>
      </footer>
    </body></html>`);
    Object.assign(globalThis, {
      document, window,
      HTMLAnchorElement: window.HTMLAnchorElement,
      HTMLElement: window.HTMLElement,
      Element: window.Element,
    });

    intentLabelingModule.mount(document.body as unknown as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const badges = document.querySelectorAll('[data-intent-badge]');
    expect(badges.length).toBe(0);

    const footerLink = document.querySelector('footer a') as HTMLElement | null;
    const footerHasBadge = footerLink?.nextElementSibling?.hasAttribute('data-intent-badge') ?? false;
    expect(footerHasBadge).toBe(false);
  });
});

describe('intent labeling prompt context', () => {
  let intentLabelingModule: (typeof import('./index.ts'))['default'];

  beforeEach(async () => {
    if (typeof globalThis.document === 'undefined') {
      const { document: doc, window: win } = parseHTML('<!DOCTYPE html><html><body></body></html>');
      globalThis.document = doc as unknown as Document;
      globalThis.window = win as unknown as Window & typeof globalThis;
    }
    if (!intentLabelingModule) {
      ({ default: intentLabelingModule } = await import('./index.ts'));
    }
    sendMessageMock.mockReset();
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') return 0;
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      return '[]';
    });
    intentLabelingModule.unmount();
  });

  it('includes page topics in generateReasons system prompt', async () => {
    const { document, window } = parseHTML(`<!DOCTYPE html><html><body>
      <main>
        <p>astronomy telescope galaxy astronomy telescope stargazing</p>
        ${Array.from({ length: 11 }, (_, i) => `<a href="https://example.com/${i + 1}">astronomy link ${i + 1}</a>`).join('')}
      </main>
    </body></html>`);
    globalThis.document = document as unknown as Document;
    globalThis.window = window as unknown as Window & typeof globalThis;

    intentLabelingModule.mount(document.body as unknown as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sendMessageMock).toHaveBeenCalledWith('requestCompletion', expect.any(Object));
    const completionCall = (sendMessageMock.mock.calls as unknown[][]).find((c) => c[0] === 'requestCompletion');
    const call = completionCall?.[1] as { messages?: Array<{ role: string; content: string }> } | undefined;
    const systemPrompt = call?.messages?.find((message) => message.role === 'system')?.content ?? '';
    expect(systemPrompt).toContain('astronomy');
    expect(systemPrompt).toContain('telescope');
  });

  it('parses markdown-fenced JSON reasons from LLM and updates badges', async () => {
    let scoreCallIndex = 0;
    sendMessageMock.mockImplementation(async (type: string) => {
      if (type === 'scoreTopics') {
        const raw = scoreCallIndex < 4 ? 0.7 : -0.1;
        scoreCallIndex++;
        return raw;
      }
      if (type === 'getSettings') return { llm: { url: '', apiKey: '', model: '' }, breathingLightColor: '#3b82f6', breathingLightEnabled: true, showYellowBadges: false };
      const reasons = Array.from({ length: 11 }, (_, i) => ({
        url: `https://example.com/${i + 1}`,
        reason: 'Scored',
      }));
      return '```json\n' + JSON.stringify(reasons) + '\n```';
    });

    const { document, window } = parseHTML(`<!DOCTYPE html><html><body>
      <main>
        <p>astronomy telescope galaxy astronomy telescope stargazing</p>
        ${Array.from({ length: 11 }, (_, i) => `<a href="https://example.com/${i + 1}">link ${i + 1}</a>`).join('')}
      </main>
    </body></html>`);
    globalThis.document = document as unknown as Document;
    globalThis.window = window as unknown as Window & typeof globalThis;

    intentLabelingModule.mount(document.body as unknown as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const badges = document.querySelectorAll('[data-intent-badge]');
    expect(badges.length).toBe(4);

    const greenBadges = [...badges].filter(
      (b) => (b as unknown as HTMLElement).style.background === '#22c55e',
    );
    const yellowBadges = [...badges].filter(
      (b) => (b as unknown as HTMLElement).style.background === '#eab308',
    );

    expect(greenBadges.length).toBe(4);
    expect(yellowBadges.length).toBe(0);
  });
});
