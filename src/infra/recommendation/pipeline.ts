import type { Candidate } from './candidate-gen.ts';
import type { ScoredCandidate } from './scorer.ts';

export interface PipelineDeps {
  candidateGen: { generate(): Promise<Candidate[]> };
  scorer: { score(candidates: Candidate[]): Promise<ScoredCandidate[]> };
  filter: { apply(scored: ScoredCandidate[]): Promise<ScoredCandidate[]> };
  saveCheckpoint: (stage: string, data: unknown) => Promise<void>;
  loadCheckpoint: () => Promise<{ stage: string; data: unknown } | undefined>;
}

type PipelineStage = 'stage1' | 'stage2';

export class RecommendationPipeline {
  constructor(private readonly deps: PipelineDeps) {}

  async run(): Promise<ScoredCandidate[]> {
    const checkpoint = await this.deps.loadCheckpoint();

    if (checkpoint?.stage === 'stage2') {
      const scored = checkpoint.data as ScoredCandidate[];
      return this.deps.filter.apply(scored);
    }

    if (checkpoint?.stage === 'stage1') {
      const candidates = checkpoint.data as Candidate[];
      const scored = await this.deps.scorer.score(candidates);
      await this.deps.saveCheckpoint('stage2', scored);
      return this.deps.filter.apply(scored);
    }

    const generated = await this.deps.candidateGen.generate();
    if (generated.length === 0) {
      return [];
    }

    await this.deps.saveCheckpoint('stage1', generated);

    const scored = await this.deps.scorer.score(generated);
    await this.deps.saveCheckpoint('stage2', scored);

    return this.deps.filter.apply(scored);
  }
}

export type { PipelineStage };
