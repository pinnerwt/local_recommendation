import type { FeedItem } from './feed-loader.ts';

export interface CardViewModel {
  title: string;
  insight: string;
  domain: string;
  date: string;
  relevanceTag: string;
  sourceType: string;
}

export function toCardViewModel(item: FeedItem): CardViewModel {
  return {
    title: item.title,
    insight: item.insight,
    domain: item.domain,
    date: item.date,
    relevanceTag: item.relevanceTag,
    sourceType: item.sourceType,
  };
}
