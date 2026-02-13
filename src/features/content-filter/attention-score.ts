import { cosineSimilarity } from '../../infra/recommendation/scorer.ts';
import type { TopicVector } from '../../infra/recommendation/user-embedding.ts';

export interface AttentionScoreDeps {
  getUserEmbedding: () => Promise<Record<string, number>>;
  getPageTopics: () => string[];
}

export interface AttentionTracker {
  computeInitialScore(pageTopics: string[]): Promise<number>;
  adjustForIdle(currentScore: number, idleSeconds: number): number;
  getScore(): number;
}

const IDLE_THRESHOLD_SECONDS = 30;
const DECREMENT_STEP_SECONDS = 10;

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function topicsToVector(topics: string[]): TopicVector {
  const vector: TopicVector = {};
  for (const topic of topics) {
    vector[topic] = (vector[topic] ?? 0) + 1;
  }
  return vector;
}

export class AttentionScoreTracker implements AttentionTracker {
  private score = 0;

  constructor(private readonly deps: AttentionScoreDeps) {}

  async computeInitialScore(pageTopics: string[]): Promise<number> {
    const userEmbedding = await this.deps.getUserEmbedding();
    const topicVector = topicsToVector(pageTopics.length > 0 ? pageTopics : this.deps.getPageTopics());
    const baseScore = cosineSimilarity(userEmbedding, topicVector) * 100;
    this.score = clampScore(baseScore);
    return this.score;
  }

  adjustForIdle(currentScore: number, idleSeconds: number): number {
    if (idleSeconds <= IDLE_THRESHOLD_SECONDS) {
      this.score = clampScore(currentScore);
      return this.score;
    }

    const excessIdle = idleSeconds - IDLE_THRESHOLD_SECONDS;
    const decrement = Math.floor(excessIdle / DECREMENT_STEP_SECONDS);
    this.score = clampScore(currentScore - decrement);
    return this.score;
  }

  getScore(): number {
    return this.score;
  }
}
