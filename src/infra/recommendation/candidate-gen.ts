import type { TopicVector } from './user-embedding.ts';
import { cosineSimilarity } from './scorer.ts';

export interface HistoryEntry {
  url: string;
  title: string;
  domain: string;
  topics: string[];
  dwellMs: number;
  scrollDepth: number;
  visitCount: number;
  lastVisit: number;
}

export interface TrendingItem {
  url: string;
  title: string;
  domain: string;
  topics: string[];
}

export interface Candidate {
  url: string;
  title: string;
  domain: string;
  topics: string[];
  source: 'in-network' | 'out-of-network' | 'trending';
  engagementScore?: number;
  lastVisit?: number;
}

export interface CandidateGenDeps {
  getRecentHistory: () => Promise<HistoryEntry[]>;
  getUserEmbedding: () => Promise<TopicVector | undefined>;
  getTrendingContent: () => Promise<TrendingItem[]>;
}

interface CandidateGenOptions {
  minPoolSize?: number;
  maxPoolSize?: number;
  similarityThreshold?: number;
}

const DEFAULT_MIN_POOL_SIZE = 100;
const DEFAULT_MAX_POOL_SIZE = 500;
const DEFAULT_SIMILARITY_THRESHOLD = 0.35;
const MIN_POSITIVE_DWELL_MS = 30_000;
const MIN_POSITIVE_SCROLL_DEPTH = 50;

function topicsToVector(topics: string[]): TopicVector {
  const vector: TopicVector = {};
  for (const topic of topics) {
    vector[topic] = (vector[topic] ?? 0) + 1;
  }
  return vector;
}

export class CandidateGenerator {
  private readonly minPoolSize: number;
  private readonly maxPoolSize: number;
  private readonly similarityThreshold: number;

  constructor(
    private readonly deps: CandidateGenDeps,
    options: CandidateGenOptions = {},
  ) {
    this.minPoolSize = options.minPoolSize ?? DEFAULT_MIN_POOL_SIZE;
    this.maxPoolSize = options.maxPoolSize ?? DEFAULT_MAX_POOL_SIZE;
    this.similarityThreshold = options.similarityThreshold ?? DEFAULT_SIMILARITY_THRESHOLD;
  }

  async generate(): Promise<Candidate[]> {
    const [history, userEmbedding, trending] = await Promise.all([
      this.deps.getRecentHistory(),
      this.deps.getUserEmbedding(),
      this.deps.getTrendingContent(),
    ]);

    const historyUrls = new Set(history.map((entry) => entry.url));
    const pool: Candidate[] = [];
    const seenUrls = new Set<string>();

    for (const entry of history) {
      if (!this.isPositiveEngagement(entry)) continue;

      const candidate: Candidate = {
        url: entry.url,
        title: entry.title,
        domain: entry.domain,
        topics: [...entry.topics],
        source: 'in-network',
        engagementScore: entry.dwellMs,
        lastVisit: entry.lastVisit,
      };
      pool.push(candidate);
      seenUrls.add(candidate.url);
    }

    if (userEmbedding) {
      for (const item of trending) {
        if (historyUrls.has(item.url) || seenUrls.has(item.url)) continue;

        const similarity = cosineSimilarity(userEmbedding, topicsToVector(item.topics));
        if (similarity < this.similarityThreshold) continue;

        const candidate: Candidate = {
          url: item.url,
          title: item.title,
          domain: item.domain,
          topics: [...item.topics],
          source: 'out-of-network',
        };
        pool.push(candidate);
        seenUrls.add(candidate.url);
      }
    }

    if (pool.length < this.minPoolSize) {
      for (const item of trending) {
        if (seenUrls.has(item.url)) continue;

        const candidate: Candidate = {
          url: item.url,
          title: item.title,
          domain: item.domain,
          topics: [...item.topics],
          source: 'trending',
        };
        pool.push(candidate);
        seenUrls.add(candidate.url);

        if (pool.length >= this.minPoolSize) break;
      }
    }

    if (pool.length > this.maxPoolSize) {
      return pool.slice(0, this.maxPoolSize);
    }

    return pool;
  }

  private isPositiveEngagement(entry: HistoryEntry): boolean {
    return entry.dwellMs > MIN_POSITIVE_DWELL_MS && entry.scrollDepth > MIN_POSITIVE_SCROLL_DEPTH;
  }
}
