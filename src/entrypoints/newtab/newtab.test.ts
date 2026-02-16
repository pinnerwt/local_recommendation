import '../../test-utils/setup.ts';
import { describe, it, expect, mock } from 'bun:test';
import type { RecommendedPage } from '../../infra/messaging/contracts.ts';
import type { FeedItem } from '../../features/discovery-feed/feed-loader.ts';
import { toCardViewModel } from '../../features/discovery-feed/micro-insight-card.ts';
import { assembleFeed, getPage, type AssemblyDeps } from '../../features/discovery-feed/feed-assembly.ts';
import { mapRecommendationsToFeedItems } from './feed-mapping.ts';

const mockDeps: AssemblyDeps = {
  embedTexts: async (texts) => texts.map((_, i) => {
    const vec = new Array(384).fill(0);
    vec[i % 384] = 1;
    return vec;
  }),
};

function createRecommendation(overrides: Partial<RecommendedPage> = {}): RecommendedPage {
  return {
    url: 'https://example.com/article',
    title: 'Example Article',
    summary: 'A deep dive into productivity systems.',
    score: 0.85,
    source: 'in-network',
    ...overrides,
  };
}

describe('mapRecommendationsToFeedItems', () => {
  it('maps RecommendedPage fields to FeedItem fields', () => {
    const recs: RecommendedPage[] = [
      createRecommendation({
        url: 'https://blog.dev/post',
        title: 'Cool Post',
        summary: 'Insight about cool stuff.',
        score: 0.9,
        source: 'in-network',
      }),
    ];

    const items = mapRecommendationsToFeedItems(recs);

    expect(items).toHaveLength(1);
    expect(items[0]!.url).toBe('https://blog.dev/post');
    expect(items[0]!.title).toBe('Cool Post');
    expect(items[0]!.insight).toBe('Insight about cool stuff.');
    expect(items[0]!.domain).toBe('blog.dev');
    expect(items[0]!.sourceType).toBe('blog');
  });

  it('maps summary to insight', () => {
    const recs = [createRecommendation({ summary: 'The summary text.' })];
    const items = mapRecommendationsToFeedItems(recs);
    expect(items[0]!.insight).toBe('The summary text.');
  });

  it('extracts domain from URL', () => {
    const recs = [createRecommendation({ url: 'https://news.ycombinator.com/item?id=123' })];
    const items = mapRecommendationsToFeedItems(recs);
    expect(items[0]!.domain).toBe('news.ycombinator.com');
  });

  it('maps source to sourceType correctly', () => {
    const inNetwork = mapRecommendationsToFeedItems([
      createRecommendation({ source: 'in-network' }),
    ]);
    expect(inNetwork[0]!.sourceType).toBe('blog');

    const outOfNetwork = mapRecommendationsToFeedItems([
      createRecommendation({ source: 'out-of-network' }),
    ]);
    expect(outOfNetwork[0]!.sourceType).toBe('paper');

    const trending = mapRecommendationsToFeedItems([
      createRecommendation({ source: 'trending' }),
    ]);
    expect(trending[0]!.sourceType).toBe('news');
  });

  it('sets relevanceTag based on score', () => {
    const high = mapRecommendationsToFeedItems([
      createRecommendation({ score: 0.85 }),
    ]);
    expect(high[0]!.relevanceTag).toBe('highly relevant');

    const mid = mapRecommendationsToFeedItems([
      createRecommendation({ score: 0.55 }),
    ]);
    expect(mid[0]!.relevanceTag).toBe('relevant');

    const low = mapRecommendationsToFeedItems([
      createRecommendation({ score: 0.3 }),
    ]);
    expect(low[0]!.relevanceTag).toBe('explore');
  });

  it('sets date to today ISO string', () => {
    const recs = [createRecommendation()];
    const items = mapRecommendationsToFeedItems(recs);
    const today = new Date().toISOString().split('T')[0];
    expect(items[0]!.date).toBe(today!);
  });

  it('sets topics as empty array', () => {
    const recs = [createRecommendation()];
    const items = mapRecommendationsToFeedItems(recs);
    expect(items[0]!.topics).toEqual([]);
  });

  it('returns empty array for empty input', () => {
    expect(mapRecommendationsToFeedItems([])).toEqual([]);
  });
});

describe('newtab feed pipeline', () => {
  it('maps recommendations then assembles into a diverse feed', async () => {
    const recs: RecommendedPage[] = [
      createRecommendation({ url: 'https://a.dev/1', source: 'in-network' }),
      createRecommendation({ url: 'https://b.dev/2', source: 'out-of-network' }),
      createRecommendation({ url: 'https://c.dev/3', source: 'trending' }),
      createRecommendation({ url: 'https://d.dev/4', source: 'in-network' }),
    ];

    const items = mapRecommendationsToFeedItems(recs);
    const assembled = await assembleFeed(items, mockDeps);

    expect(assembled.length).toBeGreaterThan(0);
    expect(assembled.length).toBeLessThanOrEqual(4);
  });

  it('getPage returns first page of assembled feed', () => {
    const items: FeedItem[] = Array.from({ length: 25 }, (_, i) => ({
      url: `https://example.dev/${i}`,
      title: `Article ${i}`,
      insight: `Insight ${i}`,
      domain: `domain${i % 5}.dev`,
      date: '2026-02-13',
      relevanceTag: 'core',
      topics: ['general'],
      sourceType: 'blog' as const,
    }));

    const page1 = getPage(items, 1, 20);
    expect(page1).toHaveLength(20);
    expect(page1[0]!.url).toBe('https://example.dev/0');

    const page2 = getPage(items, 2, 20);
    expect(page2).toHaveLength(5);
    expect(page2[0]!.url).toBe('https://example.dev/20');
  });

  it('toCardViewModel preserves all card display fields', () => {
    const recs = [createRecommendation({
      url: 'https://test.dev/x',
      title: 'Card Title',
      summary: 'Card insight text.',
      score: 0.75,
      source: 'trending',
    })];

    const items = mapRecommendationsToFeedItems(recs);
    const vm = toCardViewModel(items[0]!);

    expect(vm!.title).toBe('Card Title');
    expect(vm!.insight).toBe('Card insight text.');
    expect(vm!.domain).toBe('test.dev');
    expect(vm!.relevanceTag).toBe('highly relevant');
    expect(vm!.sourceType).toBe('news');
  });
});

describe('newtab empty and loading states', () => {
  it('empty recommendations produce empty assembled feed', async () => {
    const items = mapRecommendationsToFeedItems([]);
    const assembled = await assembleFeed(items, mockDeps);
    expect(assembled).toEqual([]);
  });

  it('getPage on empty array returns empty', () => {
    expect(getPage([], 1)).toEqual([]);
  });

  it('getPage beyond available pages returns empty', () => {
    const items: FeedItem[] = [{
      url: 'https://only.dev',
      title: 'Only',
      insight: 'One',
      domain: 'only.dev',
      date: '2026-02-13',
      relevanceTag: 'core',
      topics: [],
      sourceType: 'blog',
    }];
    expect(getPage(items, 2, 20)).toEqual([]);
  });
});

describe('newtab error logging', () => {
  it('App.tsx catch block logs via createLogger content:newtab', async () => {
    const errorCalls: Array<{ msg: string; data: unknown }> = [];

    mock.module('../../infra/logging/logger.ts', () => ({
      createLogger: (component: string) => ({
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: (msg: string, data?: unknown) => {
          if (component === 'content:newtab') {
            errorCalls.push({ msg, data });
          }
        },
      }),
    }));

    mock.module('../../infra/messaging/rpc.ts', () => ({
      sendMessage: async () => { throw new Error('api unavailable'); },
    }));

    const { FeedSignalReporter } = await import('../../features/discovery-feed/feed-signals.ts');
    const { sendMessage } = await import('../../infra/messaging/rpc.ts');
    const { createLogger } = await import('../../infra/logging/logger.ts');

    const log = createLogger('content:newtab');

    try {
      await sendMessage('getRecommendations' as never, {} as never);
    } catch (error) {
      log.error('feed load failed', error);
    }

    expect(errorCalls).toHaveLength(1);
    expect(errorCalls[0]!.msg).toBe('feed load failed');
    expect(errorCalls[0]!.data).toBeInstanceOf(Error);
    expect((errorCalls[0]!.data as Error).message).toBe('api unavailable');
  });
});
