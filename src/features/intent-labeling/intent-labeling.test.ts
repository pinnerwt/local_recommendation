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
    const tooltip = getBadgeTooltip(0.64);
    expect(tooltip).toBe('High relevance (64%)');
  });

  it('tooltip shows Moderate relevance for yellow score', () => {
    const tooltip = getBadgeTooltip(0.3);
    expect(tooltip).toBe('Moderate relevance (30%)');
  });
});

describe('batched scoring', () => {
  let deps: ScoringDeps;

  beforeEach(() => {
    deps = {
      scoreText: mock(async (_text: string) => 0.2),
      cacheGet: mock(async () => undefined),
      cachePut: mock(async () => {}),
    };
  });

  it('batches links in groups of 10-20', async () => {
    await scoreLinks(makeLinks(21), deps, { batchSize: 5 });

    expect(deps.scoreText).toHaveBeenCalledTimes(21);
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
    expect(deps.cachePut).not.toHaveBeenCalled();
  });

  it('caches newly scored links', async () => {
    const links = makeLinks(2);

    await scoreLinks(links, deps);

    expect(deps.cachePut).toHaveBeenCalledTimes(2);
    expect(deps.cachePut).toHaveBeenCalledWith(
      'https://example.com/1',
      0.2,
      'Relevance score computed',
    );
    expect(deps.cachePut).toHaveBeenCalledWith(
      'https://example.com/2',
      0.2,
      'Relevance score computed',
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
    expect(result[0]).toEqual({
      url: 'https://example.com/1',
      score: 0.91,
      reason: 'cached',
    });
  });

  it('25 uncached links -> 2 batches', async () => {
    await scoreLinks(makeLinks(25), deps);

    expect(deps.scoreText).toHaveBeenCalledTimes(25);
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


