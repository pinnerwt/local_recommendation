import type { FeedItem } from './feed-loader.ts';
import { createLogger } from '../../infra/logging/logger.ts';

const log = createLogger('feature:discovery-feed');

export interface FeedSignalDeps {
  reportSignal: (signal: {
    type: 'positive' | 'negative';
    topics: string[];
    url: string;
  }) => Promise<void>;
}

export class FeedSignalReporter {
  constructor(private readonly deps: FeedSignalDeps) {}

  reportClick(item: FeedItem): void {
    this.send('positive', item);
  }

  reportScrollPast(item: FeedItem): void {
    this.send('negative', item);
  }

  private send(type: 'positive' | 'negative', item: FeedItem): void {
    void this.deps
      .reportSignal({
        type,
        topics: item.topics,
        url: item.url,
      })
      .catch((error) => {
        log.error('feed signal reporting failed', error);
      });
  }
}
