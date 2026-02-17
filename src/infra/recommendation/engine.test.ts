import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  CandidateGenerator,
  type Candidate,
  type CandidateGenDeps,
} from './candidate-gen.ts';
import {
  RecommendationScorer,
  type ScoredCandidate,
  type ScorerDeps,
} from './scorer.ts';

function mockScoreTopics(rawScore: number) {
  return mock(async (_topics: string[]) => rawScore);
}

function mockScoreTopicsSelective(matchTopics: string[], matchScore = 0.8, defaultScore = -0.8) {
  return mock(async (topics: string[]) => {
    const hasMatch = topics.some((t) => matchTopics.includes(t));
    return hasMatch ? matchScore : defaultScore;
  });
}
import {
  RecommendationFilter,
  type FilterDeps,
} from './filter.ts';
import {
  RecommendationPipeline,
  type PipelineDeps,
} from './pipeline.ts';

describe('CandidateGenerator', () => {
  let deps: CandidateGenDeps;
  let generator: CandidateGenerator;

  beforeEach(() => {
    deps = {
      getRecentHistory: mock(async () => []),
      scoreTopics: mockScoreTopics(0),
      getTrendingContent: mock(async () => []),
    };
    generator = new CandidateGenerator(deps);
  });

  it('builds in-network candidates from positive-engagement history', async () => {
    deps.getRecentHistory = mock(async () => [
      {
        url: 'https://a.dev/post-1',
        title: 'Post 1',
        domain: 'a.dev',
        topics: ['ts'],
        dwellMs: 31_000,
        scrollDepth: 60,
        visitCount: 2,
        lastVisit: Date.now(),
      },
    ]);
    deps.getTrendingContent = mock(async () =>
      Array.from({ length: 120 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: 'trend.dev',
        topics: ['news'],
      })),
    );
    generator = new CandidateGenerator(deps);

    const result = await generator.generate();
    const inNetwork = result.find((c) => c.url === 'https://a.dev/post-1');
    expect(inNetwork).toBeDefined();
    expect(inNetwork!.source).toBe('in-network');
  });

  it('passes emotions from history entry to in-network candidate', async () => {
    const emotions = { joy: 0.8, anger: 0.1 };
    deps.getRecentHistory = mock(async () => [
      {
        url: 'https://a.dev/with-emotions',
        title: 'Emotional Post',
        domain: 'a.dev',
        topics: ['ts'],
        dwellMs: 31_000,
        scrollDepth: 60,
        visitCount: 1,
        lastVisit: Date.now(),
        emotions,
      },
    ]);
    deps.getTrendingContent = mock(async () =>
      Array.from({ length: 120 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: 'trend.dev',
        topics: ['news'],
      })),
    );
    generator = new CandidateGenerator(deps);

    const result = await generator.generate();
    const candidate = result.find((c) => c.url === 'https://a.dev/with-emotions');
    expect(candidate).toBeDefined();
    expect(candidate!.emotions).toEqual(emotions);
  });

  it('omits emotions field when history entry has no emotions', async () => {
    deps.getRecentHistory = mock(async () => [
      {
        url: 'https://a.dev/no-emotions',
        title: 'No Emotions',
        domain: 'a.dev',
        topics: ['ts'],
        dwellMs: 31_000,
        scrollDepth: 60,
        visitCount: 1,
        lastVisit: Date.now(),
      },
    ]);
    deps.getTrendingContent = mock(async () =>
      Array.from({ length: 120 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: 'trend.dev',
        topics: ['news'],
      })),
    );
    generator = new CandidateGenerator(deps);

    const result = await generator.generate();
    const candidate = result.find((c) => c.url === 'https://a.dev/no-emotions');
    expect(candidate).toBeDefined();
    expect(candidate!.emotions).toBeUndefined();
  });

  it('filters out low-engagement history entries', async () => {
    deps.getRecentHistory = mock(async () => [
      {
        url: 'https://a.dev/low-dwell',
        title: 'Low Dwell',
        domain: 'a.dev',
        topics: ['ts'],
        dwellMs: 10_000,
        scrollDepth: 80,
        visitCount: 1,
        lastVisit: Date.now(),
      },
      {
        url: 'https://a.dev/low-scroll',
        title: 'Low Scroll',
        domain: 'a.dev',
        topics: ['ts'],
        dwellMs: 50_000,
        scrollDepth: 20,
        visitCount: 1,
        lastVisit: Date.now(),
      },
    ]);
    deps.getTrendingContent = mock(async () =>
      Array.from({ length: 120 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: 'trend.dev',
        topics: ['news'],
      })),
    );
    generator = new CandidateGenerator(deps);

    const result = await generator.generate();
    expect(result.some((c) => c.url === 'https://a.dev/low-dwell')).toBe(false);
    expect(result.some((c) => c.url === 'https://a.dev/low-scroll')).toBe(false);
  });

  it('adds out-of-network candidates using embedding similarity', async () => {
    deps.getRecentHistory = mock(async () => [
      {
        url: 'https://history.dev/1',
        title: 'History',
        domain: 'history.dev',
        topics: ['typescript'],
        dwellMs: 40_000,
        scrollDepth: 90,
        visitCount: 1,
        lastVisit: Date.now(),
      },
    ]);
    deps.scoreTopics = mockScoreTopicsSelective(['typescript', 'bun']);
    deps.getTrendingContent = mock(async () => [
      {
        url: 'https://external.dev/good-fit',
        title: 'Good fit',
        domain: 'external.dev',
        topics: ['typescript', 'bun'],
      },
      {
        url: 'https://external.dev/bad-fit',
        title: 'Bad fit',
        domain: 'external.dev',
        topics: ['gardening'],
      },
      ...Array.from({ length: 110 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: 'trend.dev',
        topics: ['news'],
      })),
    ]);
    generator = new CandidateGenerator(deps, { similarityThreshold: 0.4 });

    const result = await generator.generate();
    const outOfNetwork = result.find((c) => c.url === 'https://external.dev/good-fit');
    expect(outOfNetwork).toBeDefined();
    expect(outOfNetwork!.source).toBe('out-of-network');
    expect(result.some((c) => c.url === 'https://external.dev/bad-fit' && c.source === 'out-of-network')).toBe(false);
  });

  it('pads with trending candidates when pool is below 100', async () => {
    deps.getRecentHistory = mock(async () => []);
    deps.scoreTopics = mockScoreTopics(-0.5);
    deps.getTrendingContent = mock(async () =>
      Array.from({ length: 130 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: 'trend.dev',
        topics: ['news'],
      })),
    );
    generator = new CandidateGenerator(deps);

    const result = await generator.generate();
    expect(result.length).toBeGreaterThanOrEqual(100);
    expect(result.some((c) => c.source === 'trending')).toBe(true);
  });

  it('caps candidate pool at 500', async () => {
    deps.getRecentHistory = mock(async () =>
      Array.from({ length: 400 }, (_, i) => ({
        url: `https://history.dev/${i}`,
        title: `History ${i}`,
        domain: 'history.dev',
        topics: ['ts'],
        dwellMs: 45_000,
        scrollDepth: 90,
        visitCount: 1,
        lastVisit: Date.now(),
      })),
    );
    deps.scoreTopics = mockScoreTopics(0.8);
    deps.getTrendingContent = mock(async () =>
      Array.from({ length: 700 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: i % 2 === 0 ? 'trend.dev' : 'outside.dev',
        topics: ['ts'],
      })),
    );
    generator = new CandidateGenerator(deps, { similarityThreshold: 0.1 });

    const result = await generator.generate();
    expect(result.length).toBe(500);
  });

  it('ensures pool is at least 100 when enough trending exists', async () => {
    deps.getRecentHistory = mock(async () => []);
    deps.scoreTopics = mockScoreTopics(-0.5);
    deps.getTrendingContent = mock(async () =>
      Array.from({ length: 100 }, (_, i) => ({
        url: `https://trend.dev/${i}`,
        title: `Trend ${i}`,
        domain: 'trend.dev',
        topics: ['news'],
      })),
    );
    generator = new CandidateGenerator(deps);

    const result = await generator.generate();
    expect(result.length).toBe(100);
  });
});

describe('RecommendationScorer', () => {
  let deps: ScorerDeps;
  let scorer: RecommendationScorer;

  beforeEach(() => {
    deps = {
      scoreTopics: mockScoreTopics(0.8),
      computeToneScore: mock(async (_candidate: Candidate) => 0.5),
      checkpoint: mock(async () => {}),
      getCheckpoint: mock(async () => undefined),
    };
    scorer = new RecommendationScorer(deps);
  });

  it('computes recency decay with 24h half-life', async () => {
    const now = Date.now();
    const candidates: Candidate[] = [
      { url: 'https://a.com/now', title: 'now', domain: 'a.com', topics: ['typescript'], source: 'in-network', lastVisit: now, engagementScore: 0 },
      { url: 'https://a.com/24h', title: '24h', domain: 'a.com', topics: ['typescript'], source: 'in-network', lastVisit: now - 24 * 60 * 60 * 1000, engagementScore: 0 },
      { url: 'https://a.com/48h', title: '48h', domain: 'a.com', topics: ['typescript'], source: 'in-network', lastVisit: now - 48 * 60 * 60 * 1000, engagementScore: 0 },
    ];

    const scored = await scorer.score(candidates, { now, batchSize: 15 });
    expect(scored[0]!.recencyScore).toBeCloseTo(1.0, 5);
    expect(scored[1]!.recencyScore).toBeCloseTo(0.5, 2);
    expect(scored[2]!.recencyScore).toBeCloseTo(0.25, 2);
  });

  it('normalizes engagement prediction from dwell time', async () => {
    const candidates: Candidate[] = [
      {
        url: 'https://a.com/300s',
        title: '300s',
        domain: 'a.com',
        topics: ['typescript'],
        source: 'in-network',
        engagementScore: 300_000,
      },
      {
        url: 'https://a.com/150s',
        title: '150s',
        domain: 'a.com',
        topics: ['typescript'],
        source: 'in-network',
        engagementScore: 150_000,
      },
    ];

    const scored = await scorer.score(candidates, { batchSize: 15 });
    expect(scored[0]!.engagementPrediction).toBeCloseTo(1.0, 5);
    expect(scored[1]!.engagementPrediction).toBeCloseTo(0.5, 5);
  });

  it('includes toneScore in ScoredCandidate', async () => {
    deps.computeToneScore = mock(async () => 0.75);
    scorer = new RecommendationScorer(deps);

    const candidates: Candidate[] = [{
      url: 'https://a.com/1',
      title: '1',
      domain: 'a.com',
      topics: ['typescript'],
      source: 'in-network',
    }];

    const result = await scorer.score(candidates, { batchSize: 15 });
    expect(result[0]!.toneScore).toBeCloseTo(0.75, 5);
  });

  it('scores candidates with 4-factor formula (0.40 relevance + 0.20 recency + 0.20 engagement + 0.20 tone)', async () => {
    const now = Date.now();
    deps.computeToneScore = mock(async () => 0.5);
    const checkpoint = mock(async () => {});
    deps.checkpoint = checkpoint;
    scorer = new RecommendationScorer(deps);

    const candidates: Candidate[] = Array.from({ length: 25 }, (_, i) => ({
      url: `https://a.com/${i}`,
      title: `${i}`,
      domain: 'a.com',
      topics: ['typescript'],
      source: 'in-network' as const,
      lastVisit: now,
      engagementScore: 150_000,
    }));

    const result = await scorer.score(candidates, { batchSize: 15, now });
    expect(checkpoint).toHaveBeenCalledTimes(2);
    expect(result).toHaveLength(25);
    expect(result[0]!.llmScore).toBe(0);
    expect(result[0]!.totalScore).toBeCloseTo(
      0.40 * result[0]!.relevanceScore + 0.20 * result[0]!.recencyScore + 0.20 * result[0]!.engagementPrediction + 0.20 * result[0]!.toneScore,
      5,
    );
  });

  it('checkpoints after each completed batch', async () => {
    const checkpoint = mock(async () => {});
    deps.checkpoint = checkpoint;
    scorer = new RecommendationScorer(deps);

    const candidates: Candidate[] = Array.from({ length: 21 }, (_, i) => ({
      url: `https://a.com/${i}`,
      title: `${i}`,
      domain: 'a.com',
      topics: ['typescript'],
      source: 'in-network',
    }));

    await scorer.score(candidates, { batchSize: 10 });
    expect(checkpoint).toHaveBeenCalledTimes(3);
  });

  it('resumes from checkpoint and skips already-scored batches', async () => {
    const resumeScored: ScoredCandidate[] = [
      {
        url: 'https://a.com/0',
        title: '0',
        domain: 'a.com',
        topics: ['typescript'],
        source: 'in-network' as const,
        relevanceScore: 1,
        recencyScore: 1,
        engagementPrediction: 1,
        toneScore: 0.5,
        llmScore: 0,
        totalScore: 1.0,
      },
    ];

    deps.getCheckpoint = mock(async () => ({
      batchIndex: 1,
      scored: resumeScored,
      version: 3,
    }));
    const checkpoint = mock(async () => {});
    deps.checkpoint = checkpoint;
    scorer = new RecommendationScorer(deps);

    const candidates: Candidate[] = Array.from({ length: 25 }, (_, i) => ({
      url: `https://a.com/${i}`,
      title: `${i}`,
      domain: 'a.com',
      topics: ['typescript'],
      source: 'in-network',
    }));

    const result = await scorer.score(candidates, { batchSize: 10 });
    expect(checkpoint).toHaveBeenCalledTimes(1);
    expect(result[0]!.url).toBe('https://a.com/0');
  });

  it('discards checkpoint with wrong version and re-scores from scratch', async () => {
    const staleScored: ScoredCandidate[] = [
      {
        url: 'https://a.com/stale',
        title: 'stale',
        domain: 'a.com',
        topics: ['typescript'],
        source: 'in-network' as const,
        relevanceScore: 1,
        recencyScore: 1,
        engagementPrediction: 1,
        toneScore: 0.5,
        llmScore: 0,
        totalScore: 1.0,
      },
    ];

    deps.getCheckpoint = mock(async () => ({
      batchIndex: 1,
      scored: staleScored,
      version: 2,
    }));
    const checkpoint = mock(async () => {});
    deps.checkpoint = checkpoint;
    scorer = new RecommendationScorer(deps);

    const candidates: Candidate[] = Array.from({ length: 10 }, (_, i) => ({
      url: `https://a.com/${i}`,
      title: `${i}`,
      domain: 'a.com',
      topics: ['typescript'],
      source: 'in-network' as const,
    }));

    const result = await scorer.score(candidates, { batchSize: 10 });
    expect(result).toHaveLength(10);
    expect(checkpoint).toHaveBeenCalledTimes(1);
    expect(result.every((c) => c.url !== 'https://a.com/stale')).toBe(true);
  });

  it('calculates weighted total score correctly with all factors', async () => {
    deps.scoreTopics = mockScoreTopics(1.0);
    deps.computeToneScore = mock(async () => 0.8);
    scorer = new RecommendationScorer(deps);

    const now = Date.now();
    const candidates: Candidate[] = [
      {
        url: 'https://a.com/item',
        title: 'Item',
        domain: 'a.com',
        topics: ['topic'],
        source: 'in-network',
        lastVisit: now,
        engagementScore: 150_000,
      },
    ];

    const result = await scorer.score(candidates, { now, batchSize: 15 });
    expect(result[0]!.totalScore).toBeCloseTo(
      0.40 * 1 + 0.20 * 1 + 0.20 * 0.5 + 0.20 * 0.8,
      5,
    );
  });

  it('uses SCORER_VERSION 3', () => {
    const { SCORER_VERSION } = require('./scorer.ts');
    expect(SCORER_VERSION).toBe(3);
  });
});

describe('RecommendationFilter', () => {
  let deps: FilterDeps;
  let filter: RecommendationFilter;

  beforeEach(() => {
    deps = {
      getWhitelistedDomains: mock(async () => ['known.dev']),
      getFeedbackScores: mock(async () => ({})),
    };
    filter = new RecommendationFilter(deps);
  });

  function mkScored(
    idx: number,
    domain: string,
    totalScore = 1,
    topics: string[] = ['general'],
  ): ScoredCandidate {
    return {
      url: `https://${domain}/p${idx}`,
      title: `p${idx}`,
      domain,
      topics,
      source: 'in-network',
      relevanceScore: totalScore,
      recencyScore: totalScore,
      engagementPrediction: totalScore,
      toneScore: 0,
      llmScore: 0,
      totalScore,
    };
  }

  it('applies diversity discount for repeated domains', async () => {
    const input = [
      mkScored(1, 'known.dev', 1),
      mkScored(2, 'known.dev', 1),
      mkScored(3, 'known.dev', 1),
    ];
    const result = await filter.apply(input, { limit: 3 });

    expect(result[0]!.totalScore).toBeCloseTo(1.0, 5);
    expect(result[1]!.totalScore).toBeCloseTo(0.5, 5);
    expect(result[2]!.totalScore).toBeCloseTo(0.25, 5);
  });

  it('uses diversity floor for fourth and later domain repeats', async () => {
    const input = [
      mkScored(1, 'known.dev', 1),
      mkScored(2, 'known.dev', 1),
      mkScored(3, 'known.dev', 1),
      mkScored(4, 'known.dev', 1),
    ];
    const result = await filter.apply(input, { limit: 4 });
    expect(result[3]!.totalScore).toBeCloseTo(0.25, 5);
  });

  it('applies feedback fatigue penalty on negatively scored topics', async () => {
    deps.getFeedbackScores = mock(async () => ({ burnout: -0.5 }));
    filter = new RecommendationFilter(deps);

    const [result] = await filter.apply([
      mkScored(1, 'known.dev', 1, ['burnout']),
    ], { limit: 1 });
    expect(result!.totalScore).toBeLessThan(1);
  });

  it('maintains approx 70/30 familiar vs novel split', async () => {
    deps.getWhitelistedDomains = mock(async () => ['known.dev']);
    filter = new RecommendationFilter(deps);

    const familiar = Array.from({ length: 10 }, (_, i) => mkScored(i, 'known.dev', 0.9));
    const novel = Array.from({ length: 10 }, (_, i) => mkScored(i, `new${i}.dev`, 0.9));
    const result = await filter.apply([...familiar, ...novel], { limit: 10 });
    const familiarCount = result.filter((c) => c.domain === 'known.dev').length;
    const novelCount = result.length - familiarCount;

    expect(familiarCount).toBe(7);
    expect(novelCount).toBe(3);
  });

  it('excludes explicitly blacklisted domains', async () => {
    deps.getWhitelistedDomains = mock(async () => ['known.dev', '-blocked.dev']);
    filter = new RecommendationFilter(deps);

    const result = await filter.apply([
      mkScored(1, 'blocked.dev', 1),
      mkScored(2, 'known.dev', 0.8),
    ], { limit: 10 });

    expect(result.some((c) => c.domain === 'blocked.dev')).toBe(false);
  });

  it('allows unvisited domains for discovery', async () => {
    deps.getWhitelistedDomains = mock(async () => ['known.dev']);
    filter = new RecommendationFilter(deps);

    const result = await filter.apply([
      mkScored(1, 'fresh.dev', 0.8),
      mkScored(2, 'known.dev', 0.9),
    ], { limit: 10 });

    expect(result.some((c) => c.domain === 'fresh.dev')).toBe(true);
  });
});

describe('RecommendationPipeline', () => {
  let deps: PipelineDeps;
  let pipeline: RecommendationPipeline;

  beforeEach(() => {
    deps = {
      candidateGen: { generate: mock(async () => []) },
      scorer: { score: mock(async (_cands: Candidate[]) => []) },
      filter: { apply: mock(async (_scored: ScoredCandidate[]) => []) },
      saveCheckpoint: mock(async () => {}),
      loadCheckpoint: mock(async () => undefined),
    };
    pipeline = new RecommendationPipeline(deps);
  });

  it('runs full pipeline generate -> score -> filter', async () => {
    const candidates: Candidate[] = [{
      url: 'https://a.dev/1',
      title: '1',
      domain: 'a.dev',
      topics: ['ts'],
      source: 'in-network',
    }];
    const scored: ScoredCandidate[] = [{
      ...candidates[0]!,
      relevanceScore: 1,
      recencyScore: 1,
      engagementPrediction: 1,
      toneScore: 0,
      llmScore: 0,
      totalScore: 1,
    }];
    deps.candidateGen.generate = mock(async () => candidates);
    deps.scorer.score = mock(async () => scored);
    deps.filter.apply = mock(async () => scored);
    pipeline = new RecommendationPipeline(deps);

    const result = await pipeline.run();
    expect(result).toEqual(scored);
  });

  it('saves checkpoint after stage 1 and stage 2', async () => {
    const candidates: Candidate[] = [{
      url: 'https://a.dev/1',
      title: '1',
      domain: 'a.dev',
      topics: ['ts'],
      source: 'in-network',
    }];
    const scored: ScoredCandidate[] = [{
      ...candidates[0]!,
      relevanceScore: 1,
      recencyScore: 1,
      engagementPrediction: 1,
      toneScore: 0,
      llmScore: 0,
      totalScore: 1,
    }];
    deps.candidateGen.generate = mock(async () => candidates);
    deps.scorer.score = mock(async () => scored);
    deps.filter.apply = mock(async () => scored);
    const stageLog: string[] = [];
    const saveCheckpoint: PipelineDeps['saveCheckpoint'] = async (stage: string, _data: unknown) => {
      stageLog.push(stage);
    };
    deps.saveCheckpoint = saveCheckpoint;
    pipeline = new RecommendationPipeline(deps);

    await pipeline.run();
    expect(stageLog).toEqual(['stage1', 'stage2']);
  });

  it('resumes from stage1 checkpoint and skips generation', async () => {
    const candidates: Candidate[] = [{
      url: 'https://a.dev/1',
      title: '1',
      domain: 'a.dev',
      topics: ['ts'],
      source: 'in-network',
    }];
    const scored: ScoredCandidate[] = [{
      ...candidates[0]!,
      relevanceScore: 1,
      recencyScore: 1,
      engagementPrediction: 1,
      toneScore: 0,
      llmScore: 0,
      totalScore: 1,
    }];

    deps.loadCheckpoint = mock(async () => ({ stage: 'stage1', data: candidates }));
    deps.scorer.score = mock(async () => scored);
    deps.filter.apply = mock(async () => scored);
    pipeline = new RecommendationPipeline(deps);

    await pipeline.run();
    expect(deps.candidateGen.generate).toHaveBeenCalledTimes(0);
  });

  it('resumes from stage2 checkpoint and skips generation and scoring', async () => {
    const scored: ScoredCandidate[] = [{
      url: 'https://a.dev/1',
      title: '1',
      domain: 'a.dev',
      topics: ['ts'],
      source: 'in-network',
      relevanceScore: 1,
      recencyScore: 1,
      engagementPrediction: 1,
      toneScore: 0,
      llmScore: 0,
      totalScore: 1,
    }];

    deps.loadCheckpoint = mock(async () => ({ stage: 'stage2', data: scored }));
    deps.filter.apply = mock(async () => scored);
    pipeline = new RecommendationPipeline(deps);

    await pipeline.run();
    expect(deps.candidateGen.generate).toHaveBeenCalledTimes(0);
    expect(deps.scorer.score).toHaveBeenCalledTimes(0);
  });

  it('returns empty array when candidate generation returns empty', async () => {
    deps.candidateGen.generate = mock(async () => []);
    pipeline = new RecommendationPipeline(deps);

    const result = await pipeline.run();
    expect(result).toEqual([]);
    expect(deps.scorer.score).toHaveBeenCalledTimes(0);
    expect(deps.filter.apply).toHaveBeenCalledTimes(0);
  });
});
