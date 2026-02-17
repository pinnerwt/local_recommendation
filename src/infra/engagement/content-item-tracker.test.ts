import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock, type Mock } from 'bun:test';
import {
  createContentItemTracker,
  type ContentItem,
  type ContentItemTrackerDeps,
  type ContentItemTracker,
} from './content-item-tracker.ts';

let observerCallback: IntersectionObserverCallback;
let observedElements: Element[] = [];
let observerDisconnected = false;

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = '0px';
  readonly thresholds: ReadonlyArray<number> = [];

  constructor(callback: IntersectionObserverCallback, _options?: IntersectionObserverInit) {
    observerCallback = callback;
  }

  observe(el: Element): void {
    observedElements.push(el);
  }

  unobserve(el: Element): void {
    observedElements = observedElements.filter((e) => e !== el);
  }

  disconnect(): void {
    observedElements = [];
    observerDisconnected = true;
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

(globalThis as unknown as Record<string, unknown>).IntersectionObserver = MockIntersectionObserver;
type ClickHandler = (ev: Event) => void;

interface MockElementExtras {
  _clickHandlers: ClickHandler[];
  _simulateClick: () => void;
}

function createMockElement(
  text: string,
  opts?: { dataId?: string; href?: string },
): HTMLElement & MockElementExtras {
  const clickHandlers: ClickHandler[] = [];

  const anchorChild = opts?.href
    ? { getAttribute: (name: string) => (name === 'href' ? opts.href : null) }
    : undefined;

  const el = {
    textContent: text,
    dataset: { id: opts?.dataId },
    getAttribute: (name: string) => {
      if (name === 'data-id') return opts?.dataId ?? null;
      return null;
    },
    querySelector: (selector: string) => {
      if (selector === 'a[href]' && anchorChild) return anchorChild;
      return null;
    },
    addEventListener: (event: string, handler: ClickHandler) => {
      if (event === 'click') clickHandlers.push(handler);
    },
    removeEventListener: (event: string, handler: ClickHandler) => {
      if (event === 'click') {
        const idx = clickHandlers.indexOf(handler);
        if (idx >= 0) clickHandlers.splice(idx, 1);
      }
    },
    _clickHandlers: clickHandlers,
    _simulateClick: () => {
      for (const h of [...clickHandlers]) h(new Event('click'));
    },
  } as unknown as HTMLElement & MockElementExtras;

  return el;
}

function simulateIntersection(
  entries: Array<{ target: Element; isIntersecting: boolean; time?: number }>,
): void {
  const mapped = entries.map((e) => ({
    target: e.target,
    isIntersecting: e.isIntersecting,
    time: e.time ?? performance.now(),
    boundingClientRect: {} as DOMRectReadOnly,
    intersectionRatio: e.isIntersecting ? 1 : 0,
    intersectionRect: {} as DOMRectReadOnly,
    rootBounds: null,
  })) as IntersectionObserverEntry[];
  observerCallback(mapped, {} as IntersectionObserver);
}

let querySelectorResult: Element[] = [];

function mockQuerySelectorAll(): void {
  if (!globalThis.document) {
    (globalThis as unknown as Record<string, unknown>).document = {} as Document;
  }
  (globalThis.document as unknown as Record<string, unknown>).querySelectorAll = () =>
    querySelectorResult;
}

describe('ContentItemTracker', () => {
  let deps: ContentItemTrackerDeps;
  let extractTopics: Mock<(text: string) => Promise<string[]>>;
  let extractEmotions: Mock<(text: string) => Promise<Record<string, number>>>;
  let onPositiveEngagement: Mock<(item: ContentItem) => void>;
  let onNegativeEngagement: Mock<(item: ContentItem) => void>;
  let getContentItemSelector: Mock<() => string | null>;
  let tracker: ContentItemTracker;
  let nowMs: number;

  beforeEach(() => {
    observedElements = [];
    observerDisconnected = false;
    querySelectorResult = [];
    nowMs = 10_000;

    (globalThis.Date as unknown as Record<string, unknown>).now = () => nowMs;

    extractTopics = mock(async (text: string) => {
      if (text.includes('typescript')) return ['typescript', 'programming'];
      if (text.includes('cooking')) return ['cooking', 'food'];
      return ['general'];
    });
    extractEmotions = mock(async (text: string): Promise<Record<string, number>> => {
      if (text.includes('typescript')) return { curiosity: 0.8, admiration: 0.5 };
      if (text.includes('cooking')) return { joy: 0.7, desire: 0.4 };
      return { neutral: 1.0 };
    });
    onPositiveEngagement = mock(() => {});
    onNegativeEngagement = mock(() => {});
    getContentItemSelector = mock(() => '.feed-item');

    deps = {
      extractTopics,
      extractEmotions,
      onPositiveEngagement,
      onNegativeEngagement,
      getContentItemSelector,
    };

    mockQuerySelectorAll();
  });

  it('discovers items matching selector and observes them', () => {
    const el1 = createMockElement('Item one about typescript', { dataId: 'a1' });
    const el2 = createMockElement('Item two about cooking', { dataId: 'a2' });
    querySelectorResult = [el1, el2];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    expect(getContentItemSelector).toHaveBeenCalledTimes(1);
    expect(observedElements).toHaveLength(2);
    expect(observedElements[0]).toBe(el1);
    expect(observedElements[1]).toBe(el2);
  });

  it('fires onPositiveEngagement when item visible > 3s', async () => {
    const el = createMockElement('Learn typescript today', { dataId: 'pos1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);

    nowMs = 13_500;
    simulateIntersection([{ target: el, isIntersecting: false }]);

    await flushPromises();

    expect(onPositiveEngagement).toHaveBeenCalledTimes(1);
    const item = onPositiveEngagement.mock.calls[0]![0];
    expect(item.id).toBe('pos1');
    expect(item.topics).toEqual(['typescript', 'programming']);
  });

  it('fires onNegativeEngagement when item visible < 1s', async () => {
    const el = createMockElement('Quick cooking tip', { dataId: 'neg1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);

    nowMs = 10_500;
    simulateIntersection([{ target: el, isIntersecting: false }]);

    await flushPromises();

    expect(onNegativeEngagement).toHaveBeenCalledTimes(1);
    const item = onNegativeEngagement.mock.calls[0]![0];
    expect(item.id).toBe('neg1');
    expect(item.topics).toEqual(['cooking', 'food']);
  });

  it('fires no engagement callback when dwell is in neutral zone (1-3s)', async () => {
    const el = createMockElement('Neutral content zone', { dataId: 'neut1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);

    nowMs = 12_000;
    simulateIntersection([{ target: el, isIntersecting: false }]);

    await flushPromises();

    expect(onPositiveEngagement).toHaveBeenCalledTimes(0);
    expect(onNegativeEngagement).toHaveBeenCalledTimes(0);
  });

  it('fires onPositiveEngagement on click', async () => {
    const el = createMockElement('Clickable typescript article', {
      dataId: 'click1',
      href: 'https://example.com/article',
    });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    el._simulateClick();
    await flushPromises();

    expect(onPositiveEngagement).toHaveBeenCalledTimes(1);
    const item = onPositiveEngagement.mock.calls[0]![0];
    expect(item.id).toBe('click1');
    expect(item.topics).toEqual(['typescript', 'programming']);
    expect(item.url).toBe('https://example.com/article');
  });

  it('extracts topics on first visibility observation', async () => {
    const el = createMockElement('First typescript sighting', { dataId: 'ext1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);

    nowMs = 14_000;
    simulateIntersection([{ target: el, isIntersecting: false }]);

    await flushPromises();

    expect(extractTopics).toHaveBeenCalledTimes(1);
    expect(extractTopics.mock.calls[0]![0]).toContain('typescript');
    const item = onPositiveEngagement.mock.calls[0]![0];
    expect(item.topics).toEqual(['typescript', 'programming']);
  });

  it('reuses cached topics on subsequent observations — extractTopics NOT called again', async () => {
    const el = createMockElement('Reusable typescript content', { dataId: 'cache1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);
    nowMs = 14_000;
    simulateIntersection([{ target: el, isIntersecting: false }]);
    await flushPromises();

    expect(extractTopics).toHaveBeenCalledTimes(1);

    nowMs = 20_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);
    nowMs = 20_200;
    simulateIntersection([{ target: el, isIntersecting: false }]);
    await flushPromises();

    expect(extractTopics).toHaveBeenCalledTimes(1);
    expect(onNegativeEngagement).toHaveBeenCalledTimes(1);
    expect(onNegativeEngagement.mock.calls[0]![0].topics).toEqual(['typescript', 'programming']);
  });

  it('uses fallback selectors when getContentItemSelector returns null', () => {
    getContentItemSelector.mockReturnValue(null);
    const el = createMockElement('Fallback content', { dataId: 'fb1' });
    querySelectorResult = [el];

    let capturedSelector = '';
    (globalThis.document as unknown as Record<string, unknown>).querySelectorAll = (selector: string) => {
      capturedSelector = selector;
      return querySelectorResult;
    };

    tracker = createContentItemTracker(deps);
    tracker.observe();

    expect(capturedSelector).toBe('article, [role="article"], .post, .card');
    expect(observedElements).toHaveLength(1);
  });

  it('disconnect() cleans up observer and click handlers', async () => {
    const el = createMockElement('Disconnect test typescript', { dataId: 'dc1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    expect(observedElements).toHaveLength(1);

    tracker.disconnect();

    expect(observerDisconnected).toBe(true);

    el._simulateClick();
    await flushPromises();
    expect(onPositiveEngagement).toHaveBeenCalledTimes(0);
  });

  it('tracks multiple items independently with own dwell timers', async () => {
    const elA = createMockElement('typescript deep dive article', { dataId: 'multi-a' });
    const elB = createMockElement('quick cooking recipe', { dataId: 'multi-b' });
    querySelectorResult = [elA, elB];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([
      { target: elA, isIntersecting: true },
      { target: elB, isIntersecting: true },
    ]);

    nowMs = 14_000;
    simulateIntersection([{ target: elA, isIntersecting: false }]);
    await flushPromises();

    expect(onPositiveEngagement).toHaveBeenCalledTimes(1);
    expect(onPositiveEngagement.mock.calls[0]![0].id).toBe('multi-a');

    nowMs = 10_300;
    simulateIntersection([{ target: elB, isIntersecting: false }]);
    await flushPromises();

    expect(onNegativeEngagement).toHaveBeenCalledTimes(1);
    expect(onNegativeEngagement.mock.calls[0]![0].id).toBe('multi-b');
    expect(onNegativeEngagement.mock.calls[0]![0].topics).toEqual(['cooking', 'food']);
  });

  it('generates id from index when element has no data-id', () => {
    const el = createMockElement('No id content');
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    expect(observedElements).toHaveLength(1);
  });

  it('truncates text to 500 characters', async () => {
    const longText = 'typescript '.repeat(100);
    const el = createMockElement(longText, { dataId: 'trunc1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);
    nowMs = 14_000;
    simulateIntersection([{ target: el, isIntersecting: false }]);
    await flushPromises();

    const item = onPositiveEngagement.mock.calls[0]![0];
    expect(item.text.length).toBeLessThanOrEqual(500);
  });

  it('extracts url from first anchor child', async () => {
    const el = createMockElement('Link typescript content', {
      dataId: 'url1',
      href: 'https://example.com/link',
    });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    el._simulateClick();
    await flushPromises();

    expect(onPositiveEngagement.mock.calls[0]![0].url).toBe('https://example.com/link');
  });

  it('does not call extractTopics twice for concurrent visibility + click', async () => {
    const el = createMockElement('typescript concurrent check', { dataId: 'conc1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);

    el._simulateClick();

    nowMs = 14_000;
    simulateIntersection([{ target: el, isIntersecting: false }]);

    await flushPromises();

    expect(extractTopics).toHaveBeenCalledTimes(1);
  });

  it('extracts emotions alongside topics on positive engagement', async () => {
    const el = createMockElement('Learn typescript today', { dataId: 'emo1' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);

    nowMs = 13_500;
    simulateIntersection([{ target: el, isIntersecting: false }]);

    await flushPromises();

    expect(extractEmotions).toHaveBeenCalledTimes(1);
    const item = onPositiveEngagement.mock.calls[0]![0];
    expect(item.emotions).toEqual({ curiosity: 0.8, admiration: 0.5 });
  });

  it('ContentItem has emotions field populated after engagement', async () => {
    const el = createMockElement('Quick cooking tip', { dataId: 'emo2' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    el._simulateClick();
    await flushPromises();

    const item = onPositiveEngagement.mock.calls[0]![0];
    expect(item.emotions).toEqual({ joy: 0.7, desire: 0.4 });
  });

  it('gracefully handles extractEmotions failure with empty emotions', async () => {
    extractEmotions.mockImplementation(async () => {
      throw new Error('Emotion extraction failed');
    });

    const el = createMockElement('Failing emotion extraction', { dataId: 'emo3' });
    querySelectorResult = [el];

    tracker = createContentItemTracker(deps);
    tracker.observe();

    nowMs = 10_000;
    simulateIntersection([{ target: el, isIntersecting: true }]);

    nowMs = 13_500;
    simulateIntersection([{ target: el, isIntersecting: false }]);

    await flushPromises();

    const item = onPositiveEngagement.mock.calls[0]![0];
    expect(item.emotions).toEqual({});
  });
});

function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}
