export interface SourceContent {
  url: string;
  title: string;
  content: string;
}

export interface SummarizedResult {
  bullets: Array<{
    text: string;
    citations: number[];
  }>;
  sources: Array<{ index: number; url: string; title: string }>;
}

export interface SummarizerDeps {
  fetchResults: (query: string) => Promise<Array<{ url: string; title: string }>>;
  extractContent: (url: string) => Promise<string>;
  llmSummarize: (
    query: string,
    sources: SourceContent[],
  ) => Promise<SummarizedResult>;
}

import { createLogger } from '../../infra/logging/logger.ts';

const MAX_SOURCES = 5;
const log = createLogger('feature:web-summaries');

export async function summarizeQuery(
  query: string,
  deps: SummarizerDeps,
): Promise<SummarizedResult> {
  const topResults = (await deps.fetchResults(query)).slice(0, MAX_SOURCES);

  const extracted = await Promise.all(
    topResults.map(async (result) => {
      try {
        const content = await deps.extractContent(result.url);
        return {
          url: result.url,
          title: result.title,
           content,
         } satisfies SourceContent;
       } catch (e) {
         log.error('summarization failed', e);
         return null;
       }
    }),
  );

  const sourceContents = extracted.filter(
    (source): source is SourceContent => source !== null,
  );

  const llmResult = await deps.llmSummarize(query, sourceContents);

  const indexedSources = sourceContents.map((source, sourceIndex) => ({
    index: sourceIndex + 1,
    url: source.url,
    title: source.title,
  }));

  return {
    ...llmResult,
    sources: indexedSources,
  };
}
