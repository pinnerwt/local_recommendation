export interface ScoringDeps {
  batchScore: (links: Array<{ url: string; text: string }>) => Promise<Array<{ url: string; score: number; reason: string }>>;
  cacheGet: (url: string) => Promise<{ score: number; reason: string } | undefined>;
  cachePut: (url: string, score: number, reason: string) => Promise<void>;
}

export interface ScoringOptions {
  batchSize?: number;
}

export interface LinkScore {
  url: string;
  score: number;
  reason: string;
}

export interface PendingLinkScore {
  url: string;
  score: number | null;
  reason: string;
}

export interface ScoringProgress {
  completed: number;
  total: number;
  items: PendingLinkScore[];
}

const DEFAULT_BATCH_SIZE = 15;
const MIN_BATCH_SIZE = 10;
const MAX_BATCH_SIZE = 20;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toProgress(
  links: Array<{ url: string; text: string }>,
  byUrl: Map<string, PendingLinkScore>,
): ScoringProgress {
  const items = links.map((link) =>
    byUrl.get(link.url) ?? {
      url: link.url,
      score: null,
      reason: 'Pending relevance analysis',
    },
  );
  const completed = items.filter((item) => item.score !== null).length;
  return {
    completed,
    total: links.length,
    items,
  };
}

export async function scoreLinks(
  links: Array<{ url: string; text: string }>,
  deps: ScoringDeps,
  options: ScoringOptions = {},
  onProgress?: (progress: ScoringProgress) => void,
): Promise<LinkScore[]> {
  if (links.length === 0) {
    return [];
  }

  const batchSize = clamp(options.batchSize ?? DEFAULT_BATCH_SIZE, MIN_BATCH_SIZE, MAX_BATCH_SIZE);
  const byUrl = new Map<string, PendingLinkScore>();

  onProgress?.(toProgress(links, byUrl));

  const uncached: Array<{ url: string; text: string }> = [];
  for (const link of links) {
    const cached = await deps.cacheGet(link.url);
    if (cached) {
      byUrl.set(link.url, {
        url: link.url,
        score: cached.score,
        reason: cached.reason,
      });
      continue;
    }

    byUrl.set(link.url, {
      url: link.url,
      score: null,
      reason: 'Pending relevance analysis',
    });
    uncached.push(link);
  }

  onProgress?.(toProgress(links, byUrl));

  for (let index = 0; index < uncached.length; index += batchSize) {
    const batch = uncached.slice(index, index + batchSize);
    if (batch.length === 0) {
      continue;
    }

    const scoredBatch = await deps.batchScore(batch);
    for (const scored of scoredBatch) {
      byUrl.set(scored.url, {
        url: scored.url,
        score: scored.score,
        reason: scored.reason,
      });
      await deps.cachePut(scored.url, scored.score, scored.reason);
    }

    onProgress?.(toProgress(links, byUrl));
  }

  return links.map((link) => {
    const score = byUrl.get(link.url);
    if (!score || score.score === null) {
      return {
        url: link.url,
        score: 0,
        reason: score?.reason ?? 'No relevance score available',
      };
    }

    return {
      url: score.url,
      score: score.score,
      reason: score.reason,
    };
  });
}
