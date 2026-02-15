import { createLogger } from '../../infra/logging/logger.ts';
import type { RecommendedPage } from '../../infra/messaging/contracts.ts';
import type { FeedItem } from '../../features/discovery-feed/feed-loader.ts';

const SOURCE_MAP: Record<RecommendedPage['source'], FeedItem['sourceType']> = {
  'in-network': 'blog',
  'out-of-network': 'paper',
  'trending': 'news',
};
const log = createLogger('content:newtab');

function scoreToRelevanceTag(score: number): string {
  if (score >= 0.7) return 'highly relevant';
  if (score >= 0.4) return 'relevant';
  return 'explore';
}

export function mapRecommendationsToFeedItems(
  recs: RecommendedPage[],
): FeedItem[] {
  const today = new Date().toISOString().split('T')[0] ?? '';
  return recs.map((rec) => {
    let domain: string;
    try {
      domain = new URL(rec.url).hostname;
    } catch (e) {
      log.error('feed mapping domain extraction failed', e);
      domain = '';
    }
    return {
      url: rec.url,
      title: rec.title,
      insight: rec.summary,
      domain,
      date: today,
      relevanceTag: scoreToRelevanceTag(rec.score),
      topics: [],
      sourceType: SOURCE_MAP[rec.source],
    };
  });
}
