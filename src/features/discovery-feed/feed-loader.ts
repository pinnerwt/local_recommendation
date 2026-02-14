export interface FeedItem {
  url: string;
  title: string;
  insight: string;
  domain: string;
  date: string;
  relevanceTag: string;
  topics: string[];
  sourceType: 'paper' | 'blog' | 'forum' | 'news';
}

export interface FeedLoaderDeps {
  getRecommendations: () => Promise<FeedItem[]>;
  getCachedFeed: () => Promise<{ items: FeedItem[]; timestamp: number } | undefined>;
  cacheFeed: (items: FeedItem[]) => Promise<void>;
}

import { createLogger } from '../../infra/logging/logger.ts';

const MAX_CACHE_AGE_MS = 60 * 60 * 1000;
const log = createLogger('feature:discovery-feed');

async function refreshInBackground(deps: FeedLoaderDeps): Promise<void> {
  try {
    const freshItems = await deps.getRecommendations();
    await deps.cacheFeed(freshItems);
  } catch (e) {
    log.error('feed refresh failed', e);
    return;
  }
}

export async function loadFeed(deps: FeedLoaderDeps): Promise<FeedItem[]> {
  const cached = await deps.getCachedFeed();

  if (cached && Date.now() - cached.timestamp < MAX_CACHE_AGE_MS) {
    void refreshInBackground(deps);
    return cached.items;
  }

  try {
    const freshItems = await deps.getRecommendations();
    await deps.cacheFeed(freshItems);
    return freshItems;
  } catch (e) {
    log.error('feed loading failed', e);
    return [];
  }
}
