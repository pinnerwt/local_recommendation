import type { UserSignal } from '../messaging/contracts.ts';

export type TopicVector = Record<string, number>;

export interface EmbeddingDeps {
  llmExtractTopics: (signals: UserSignal[]) => Promise<TopicVector>;
  loadEmbedding: () => Promise<TopicVector | undefined>;
  saveEmbedding: (vector: TopicVector) => Promise<void>;
}

interface EmbeddingOptions {
  alpha?: number;
}

const DEFAULT_ALPHA = 0.3;

export class UserEmbeddingBuilder {
  private readonly alpha: number;

  constructor(
    private readonly deps: EmbeddingDeps,
    options: EmbeddingOptions = {},
  ) {
    this.alpha = options.alpha ?? DEFAULT_ALPHA;
  }

  async refresh(signals: UserSignal[]): Promise<TopicVector> {
    const newTopics = await this.deps.llmExtractTopics(signals);
    const existing = await this.deps.loadEmbedding();

    const merged = existing
      ? this.exponentialMovingAverage(existing, newTopics)
      : newTopics;

    await this.deps.saveEmbedding(merged);
    return merged;
  }

  private exponentialMovingAverage(
    existing: TopicVector,
    incoming: TopicVector,
  ): TopicVector {
    const allKeys = new Set([...Object.keys(existing), ...Object.keys(incoming)]);
    const result: TopicVector = {};

    for (const key of allKeys) {
      const oldVal = existing[key] ?? 0;
      const newVal = incoming[key] ?? 0;
      result[key] = oldVal * (1 - this.alpha) + newVal * this.alpha;
    }

    return result;
  }
}
