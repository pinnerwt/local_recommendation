import { createLogger } from '../../infra/logging/logger.ts';
import type { Prediction } from './predictor.ts';

export interface PreSummary {
  url: string;
  title: string;
  summary: string;
}

export interface SummarizerDeps {
  fetchAndExtract: (url: string) => Promise<string>;
  llmSummarize: (content: string, url: string) => Promise<string>;
  cacheGet: (url: string) => Promise<PreSummary | undefined>;
  cachePut: (summary: PreSummary) => Promise<void>;
}

const MIN_CONFIDENCE = 0.6;
const MAX_SUMMARIES = 3;
const log = createLogger('feature:predictive-preload');

export class PreSummarizer {
  constructor(private readonly deps: SummarizerDeps) {}

  async preSummarize(predictions: Prediction[]): Promise<PreSummary[]> {
    const prioritized = predictions
      .filter((prediction) => prediction.confidence > MIN_CONFIDENCE)
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, MAX_SUMMARIES);

    const results: PreSummary[] = [];

    for (const prediction of prioritized) {
      const cached = await this.deps.cacheGet(prediction.url);
      if (cached) {
        results.push(cached);
        continue;
      }

      try {
        const content = await this.deps.fetchAndExtract(prediction.url);
        const summaryText = await this.deps.llmSummarize(content, prediction.url);
        const summary: PreSummary = {
          url: prediction.url,
          title: prediction.title,
          summary: summaryText,
        };
       await this.deps.cachePut(summary);
         results.push(summary);
       } catch (e) {
         log.error('pre-summarize failed', e);
         continue;
       }
    }

    return results;
  }
}
