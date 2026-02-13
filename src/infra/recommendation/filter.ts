import type { ScoredCandidate } from './scorer.ts';

export interface FilterDeps {
  getWhitelistedDomains: () => Promise<string[]>;
  getFeedbackScores: () => Promise<Record<string, number>>;
}

export interface FilterOptions {
  diversityDecay?: number;
  diversityFloor?: number;
  exploitRatio?: number;
}

interface ApplyOptions {
  limit?: number;
}

const DEFAULT_DIVERSITY_DECAY = 0.5;
const DEFAULT_DIVERSITY_FLOOR = 0.25;
const DEFAULT_EXPLOIT_RATIO = 0.7;

export class RecommendationFilter {
  private readonly diversityDecay: number;
  private readonly diversityFloor: number;
  private readonly exploitRatio: number;

  constructor(
    private readonly deps: FilterDeps,
    options: FilterOptions = {},
  ) {
    this.diversityDecay = options.diversityDecay ?? DEFAULT_DIVERSITY_DECAY;
    this.diversityFloor = options.diversityFloor ?? DEFAULT_DIVERSITY_FLOOR;
    this.exploitRatio = options.exploitRatio ?? DEFAULT_EXPLOIT_RATIO;
  }

  async apply(scored: ScoredCandidate[], options: ApplyOptions = {}): Promise<ScoredCandidate[]> {
    if (scored.length === 0) return [];

    const [domainRules, feedbackScores] = await Promise.all([
      this.deps.getWhitelistedDomains(),
      this.deps.getFeedbackScores(),
    ]);

    const whitelist = new Set<string>();
    const blacklist = new Set<string>();
    for (const rule of domainRules) {
      if (rule.startsWith('-')) {
        blacklist.add(rule.slice(1));
      } else {
        whitelist.add(rule);
      }
    }

    const allowed = scored
      .filter((candidate) => !blacklist.has(candidate.domain))
      .map((candidate) => this.applyFatigue(candidate, feedbackScores))
      .sort((a, b) => b.totalScore - a.totalScore);

    const familiar = allowed.filter((candidate) => whitelist.has(candidate.domain));
    const novel = allowed.filter((candidate) => !whitelist.has(candidate.domain));

    const limit = Math.min(options.limit ?? allowed.length, allowed.length);
    const familiarTarget = Math.floor(limit * this.exploitRatio);
    const novelTarget = limit - familiarTarget;

    const selected: ScoredCandidate[] = [];
    selected.push(...familiar.slice(0, familiarTarget));
    selected.push(...novel.slice(0, novelTarget));

    if (selected.length < limit) {
      const leftover = [...familiar.slice(familiarTarget), ...novel.slice(novelTarget)]
        .sort((a, b) => b.totalScore - a.totalScore)
        .slice(0, limit - selected.length);
      selected.push(...leftover);
    }

    return this.applyDiversityDiscount(selected);
  }

  private applyFatigue(
    candidate: ScoredCandidate,
    feedbackScores: Record<string, number>,
  ): ScoredCandidate {
    let negativePenalty = 0;
    for (const topic of candidate.topics) {
      const score = feedbackScores[topic] ?? 0;
      if (score < 0) {
        negativePenalty += Math.abs(score);
      }
    }

    const fatigueMultiplier = Math.max(0, 1 - negativePenalty);

    return {
      ...candidate,
      totalScore: candidate.totalScore * fatigueMultiplier,
    };
  }

  private applyDiversityDiscount(candidates: ScoredCandidate[]): ScoredCandidate[] {
    const domainCounts = new Map<string, number>();

    return candidates.map((candidate) => {
      const seen = domainCounts.get(candidate.domain) ?? 0;
      const multiplier = seen === 0
        ? 1
        : Math.max(this.diversityFloor, Math.pow(this.diversityDecay, seen));

      domainCounts.set(candidate.domain, seen + 1);
      return {
        ...candidate,
        totalScore: candidate.totalScore * multiplier,
      };
    });
  }
}
