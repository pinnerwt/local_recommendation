import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { loadFeed, type FeedItem, type FeedLoaderDeps } from './feed-loader.ts';
import { toCardViewModel } from './micro-insight-card.ts';
import { assembleFeed, getPage, type AssemblyDeps } from './feed-assembly.ts';
import { FeedSignalReporter, type FeedSignalDeps } from './feed-signals.ts';

const HOUR_MS = 60 * 60 * 1000;

function makeEmbeddingVector(seed: number): number[] {
  const vec = new Array(384).fill(0);
  const startIdx = (seed * 7) % 384;
  vec[startIdx] = 1;
  vec[(startIdx + 1) % 384] = Math.sin(seed);
  vec[(startIdx + 2) % 384] = Math.cos(seed);
  const norm = Math.sqrt(vec.reduce((sum: number, v: number) => sum + v * v, 0));
  for (let i = 0; i < 384; i++) vec[i] /= norm;
  return vec;
}

function hashString(s: string): number {
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

const mockAssemblyDeps: AssemblyDeps = {
  embedTexts: async (texts) => texts.map((t) => makeEmbeddingVector(hashString(t))),
};

function createItem(overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    url: 'https://example.com/article',
    title: 'Example Article',
    insight: 'Insight text with actionable takeaway.',
    domain: 'example.com',
    date: '2026-02-01',
    relevanceTag: 'core',
    topics: ['productivity'],
    sourceType: 'blog',
    ...overrides,
  };
}

describe('loadFeed', () => {
  let deps: FeedLoaderDeps;
  const now = Date.now();

  beforeEach(() => {
    deps = {
      getRecommendations: mock(async () => [createItem({ url: 'https://fresh.dev' })]),
      getCachedFeed: mock(async () => undefined),
      cacheFeed: mock(async () => {}),
    };
  });

  it('returns cached feed if less than 1 hour old', async () => {
    const cachedItems = [createItem({ url: 'https://cached.dev' })];
    deps.getCachedFeed = mock(async () => ({
      items: cachedItems,
      timestamp: now - 5 * 60 * 1000,
    }));

    const result = await loadFeed(deps);

    expect(result).toEqual(cachedItems);
    expect(deps.getRecommendations).toHaveBeenCalledTimes(1);
  });

  it('fetches fresh feed if cache is older than 1 hour', async () => {
    deps.getCachedFeed = mock(async () => ({
      items: [createItem({ url: 'https://old-cache.dev' })],
      timestamp: now - HOUR_MS - 1,
    }));

    const result = await loadFeed(deps);

    expect(deps.getRecommendations).toHaveBeenCalledTimes(1);
    expect(result).toEqual([createItem({ url: 'https://fresh.dev' })]);
  });

  it('fetches fresh if no cache exists', async () => {
    deps.getCachedFeed = mock(async () => undefined);

    const result = await loadFeed(deps);

    expect(deps.getRecommendations).toHaveBeenCalledTimes(1);
    expect(result).toEqual([createItem({ url: 'https://fresh.dev' })]);
  });

  it('caches newly fetched feed', async () => {
    await loadFeed(deps);

    expect(deps.cacheFeed).toHaveBeenCalledTimes(1);
    expect(deps.cacheFeed).toHaveBeenCalledWith([
      createItem({ url: 'https://fresh.dev' }),
    ]);
  });

  it('returns empty array on fetch failure', async () => {
    deps.getRecommendations = mock(async () => {
      throw new Error('network down');
    });

    const result = await loadFeed(deps);

    expect(result).toEqual([]);
  });
});

describe('toCardViewModel', () => {
  it('maps FeedItem to CardViewModel correctly', () => {
    const item = createItem({
      title: 'Strong title',
      insight: 'Two sentence insight.',
      domain: 'site.dev',
      date: '2026-02-13',
      relevanceTag: 'explore',
      sourceType: 'paper',
    });

    const vm = toCardViewModel(item);

    expect(vm).toEqual({
      title: 'Strong title',
      insight: 'Two sentence insight.',
      domain: 'site.dev',
      date: '2026-02-13',
      relevanceTag: 'explore',
      sourceType: 'paper',
    });
  });

  it('all fields are present in view model', () => {
    const vm = toCardViewModel(createItem());

    expect(Object.keys(vm).sort()).toEqual([
      'date',
      'domain',
      'insight',
      'relevanceTag',
      'sourceType',
      'title',
    ]);
  });
});

describe('assembleFeed', () => {
  it('no source type exceeds 40% of total', async () => {
    const items: FeedItem[] = [
      ...Array.from({ length: 6 }, (_, i) =>
        createItem({
          url: `https://blog.dev/${i}`,
          sourceType: 'blog',
          domain: `blog${i % 2}.dev`,
        }),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        createItem({
          url: `https://paper.dev/${i}`,
          sourceType: 'paper',
          domain: `paper${i}.dev`,
        }),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        createItem({
          url: `https://forum.dev/${i}`,
          sourceType: 'forum',
          domain: `forum${i}.dev`,
        }),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        createItem({
          url: `https://news.dev/${i}`,
          sourceType: 'news',
          domain: `news${i}.dev`,
        }),
      ),
    ];

    const assembled = await assembleFeed(items, mockAssemblyDeps);
    const maxAllowed = Math.floor(assembled.length * 0.4);
    const counts: Record<string, number> = {};
    for (const item of assembled) {
      counts[item.sourceType] = (counts[item.sourceType] ?? 0) + 1;
    }
    let maxCount = 0;
    for (const count of Object.values(counts)) {
      maxCount = Math.max(maxCount, count);
    }

    expect(maxCount).toBeLessThanOrEqual(maxAllowed);
  });

  it('first 10 items contain >=3 distinct domains', async () => {
    const sourceTypes: FeedItem['sourceType'][] = ['blog', 'paper', 'forum', 'news'];
    const items = Array.from({ length: 15 }, (_, i) =>
      createItem({
        url: `https://example.dev/${i}`,
        domain: i < 10 ? `domain${i % 4}.dev` : `domain${i}.dev`,
        sourceType: sourceTypes[i % sourceTypes.length] ?? 'blog',
      }),
    );

    const assembled = await assembleFeed(items, mockAssemblyDeps);
    const firstTenDomains = new Set(
      assembled.slice(0, 10).map((item: FeedItem) => item.domain),
    );

    expect(firstTenDomains.size).toBeGreaterThanOrEqual(3);
  });

  it('~30% exploratory items (items with novel topics)', async () => {
    const items: FeedItem[] = [
      ...Array.from({ length: 7 }, (_, i) =>
        createItem({
          url: `https://core.dev/${i}`,
          topics: ['focus', 'workflow'],
          sourceType: i % 2 === 0 ? 'blog' : 'paper',
          domain: `core${i}.dev`,
        }),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        createItem({
          url: `https://novel.dev/${i}`,
          topics: [`novel-topic-${i}`],
          sourceType: i % 2 === 0 ? 'forum' : 'news',
          domain: `novel${i}.dev`,
        }),
      ),
    ];

    const assembled = await assembleFeed(items, mockAssemblyDeps, { exploratoryRatio: 0.3 });
    const firstTen = assembled.slice(0, 10);
    const exploratoryCount = firstTen.filter((item: FeedItem) =>
      item.topics.some((topic: string) => topic.startsWith('novel-topic-')),
    ).length;

    expect(exploratoryCount / firstTen.length).toBeGreaterThanOrEqual(0.3);
  });
});

describe('getPage', () => {
  it('getPage returns correct slice for given page', () => {
    const assembled = Array.from({ length: 12 }, (_, i) =>
      createItem({ url: `https://page.dev/${i}` }),
    );

    const page = getPage(assembled, 2, 5);

    expect(page).toEqual([
      createItem({ url: 'https://page.dev/5' }),
      createItem({ url: 'https://page.dev/6' }),
      createItem({ url: 'https://page.dev/7' }),
      createItem({ url: 'https://page.dev/8' }),
      createItem({ url: 'https://page.dev/9' }),
    ]);
  });

  it('getPage returns empty array for out-of-bounds page', () => {
    const assembled = Array.from({ length: 6 }, (_, i) =>
      createItem({ url: `https://page.dev/${i}` }),
    );

    expect(getPage(assembled, 3, 5)).toEqual([]);
  });
});

describe('discoveryFeedFeature module lifecycle', () => {
  const { discoveryFeedFeature } = require('./index.ts');

  beforeEach(() => {
    const savedDoc = globalThis.document;
    (globalThis as Record<string, unknown>).document = { dispatchEvent: () => true };
    discoveryFeedFeature.unmount();
    (globalThis as Record<string, unknown>).document = savedDoc;
  });

  it('mount dispatches mount event on container', () => {
    let mountFired = false;
    const container = {
      dispatchEvent: (event: { type: string }) => {
        if (event.type === 'discovery-feed:mount') mountFired = true;
        return true;
      },
    } as unknown as HTMLElement;

    discoveryFeedFeature.mount(container);

    expect(mountFired).toBe(true);
  });

  it('unmount dispatches unmount event after mount', () => {
    let unmountFired = false;
    const origDoc = globalThis.document;
    (globalThis as Record<string, unknown>).document = {
      dispatchEvent: (event: { type: string }) => {
        if (event.type === 'discovery-feed:unmount') unmountFired = true;
        return true;
      },
    };

    const container = {
      dispatchEvent: () => true,
    } as unknown as HTMLElement;

    discoveryFeedFeature.mount(container);
    discoveryFeedFeature.unmount();

    expect(unmountFired).toBe(true);
    (globalThis as Record<string, unknown>).document = origDoc;
  });

  it('double mount is idempotent (no duplicate event)', () => {
    let mountCount = 0;
    const container = {
      dispatchEvent: (event: { type: string }) => {
        if (event.type === 'discovery-feed:mount') mountCount++;
        return true;
      },
    } as unknown as HTMLElement;

    discoveryFeedFeature.mount(container);
    discoveryFeedFeature.mount(container);

    expect(mountCount).toBe(1);
  });

  it('unmount on non-mounted module is a no-op', () => {
    let unmountFired = false;
    const origDoc = globalThis.document;
    (globalThis as Record<string, unknown>).document = {
      dispatchEvent: (event: { type: string }) => {
        if (event.type === 'discovery-feed:unmount') unmountFired = true;
        return true;
      },
    };

    discoveryFeedFeature.unmount();

    expect(unmountFired).toBe(false);
    (globalThis as Record<string, unknown>).document = origDoc;
  });
});

describe('FeedSignalReporter', () => {
  let deps: FeedSignalDeps;
  let reporter: FeedSignalReporter;
  let item: FeedItem;
  let reportSignal: ReturnType<typeof mock>;

  beforeEach(() => {
    reportSignal = mock(async () => {});
    deps = {
      reportSignal,
    };
    reporter = new FeedSignalReporter(deps);
    item = createItem({
      url: 'https://signals.dev/a',
      topics: ['ai', 'focus'],
    });
  });

  it('click reports positive signal with item topics', () => {
    reporter.reportClick(item);

    expect(deps.reportSignal).toHaveBeenCalledWith({
      type: 'positive',
      topics: ['ai', 'focus'],
      url: 'https://signals.dev/a',
    });
  });

  it('scroll-past (<1s visible) reports negative signal', () => {
    reporter.reportScrollPast(item);

    expect(deps.reportSignal).toHaveBeenCalledWith({
      type: 'negative',
      topics: ['ai', 'focus'],
      url: 'https://signals.dev/a',
    });
  });

  it('includes URL in signal', () => {
    reporter.reportClick(item);
    const firstCall = reportSignal.mock.calls[0]?.[0];

    expect(firstCall.url).toBe('https://signals.dev/a');
  });
});
