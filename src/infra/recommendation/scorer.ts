import type { Candidate } from './candidate-gen.ts';

export interface ScoredCandidate extends Candidate {
  relevanceScore: number;
  recencyScore: number;
  engagementPrediction: number;
  toneScore: number;
  llmScore: number;
  totalScore: number;
}

export interface ScorerDeps {
  scoreTopics: (topics: string[]) => Promise<number>;
  computeToneScore: (candidate: Candidate) => Promise<number>;
  checkpoint: (batchIndex: number, scored: ScoredCandidate[], version: number) => Promise<void>;
  getCheckpoint: () => Promise<{ batchIndex: number; scored: ScoredCandidate[]; version?: number } | undefined>;
}

interface ScorerOptions {
  batchSize?: number;
  now?: number;
}

const ONE_HOUR_MS = 60 * 60 * 1000;
const HALF_LIFE_HOURS = 24;
const DEFAULT_BATCH_SIZE = 15;
const MIN_BATCH_SIZE = 10;
const MAX_BATCH_SIZE = 20;
const MAX_DWELL_MS = 300_000;
export const SCORER_VERSION = 3;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class RecommendationScorer {
  constructor(private readonly deps: ScorerDeps) {}

  async score(candidates: Candidate[], options: ScorerOptions = {}): Promise<ScoredCandidate[]> {
    if (candidates.length === 0) return [];

    const now = options.now ?? Date.now();
    const batchSize = clamp(options.batchSize ?? DEFAULT_BATCH_SIZE, MIN_BATCH_SIZE, MAX_BATCH_SIZE);
    const rawCheckpoint = await this.deps.getCheckpoint();
    const checkpoint = rawCheckpoint?.version === SCORER_VERSION ? rawCheckpoint : undefined;

    const scored: ScoredCandidate[] = checkpoint?.scored ? [...checkpoint.scored] : [];
    const startBatchIndex = checkpoint ? checkpoint.batchIndex + 1 : 0;

    const totalBatches = Math.ceil(candidates.length / batchSize);

    for (let batchIndex = startBatchIndex; batchIndex < totalBatches; batchIndex++) {
      const start = batchIndex * batchSize;
      const batch = candidates.slice(start, start + batchSize);
      if (batch.length === 0) continue;

      for (let i = 0; i < batch.length; i++) {
        const candidate = batch[i]!;
        const rawScore = await this.deps.scoreTopics(candidate.topics);
        const relevanceScore = (rawScore + 1) / 2;
        const recencyScore = this.computeRecencyScore(candidate.lastVisit, now);
        const engagementPrediction = this.computeEngagementPrediction(candidate.engagementScore);
        const toneScore = await this.deps.computeToneScore(candidate);
        const totalScore =
          0.40 * relevanceScore +
          0.20 * recencyScore +
          0.20 * engagementPrediction +
          0.20 * toneScore;

        scored.push({
          ...candidate,
          relevanceScore,
          recencyScore,
          engagementPrediction,
          toneScore,
          llmScore: 0,
          totalScore,
        });
      }

      await this.deps.checkpoint(batchIndex, [...scored], SCORER_VERSION);
    }

    return scored;
  }

  private computeRecencyScore(lastVisit: number | undefined, now: number): number {
    if (lastVisit === undefined) return 0;
    if (lastVisit >= now) return 1;

    const ageHours = (now - lastVisit) / ONE_HOUR_MS;
    return Math.pow(0.5, ageHours / HALF_LIFE_HOURS);
  }

  private computeEngagementPrediction(dwellMs: number | undefined): number {
    if (dwellMs === undefined || dwellMs <= 0) return 0;
    return clamp(dwellMs / MAX_DWELL_MS, 0, 1);
  }
}
