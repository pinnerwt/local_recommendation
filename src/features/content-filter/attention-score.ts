export interface AttentionScoreDeps {
  scoreTopics: (topics: string[]) => Promise<number>;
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

export class AttentionScoreTracker implements AttentionTracker {
  private score = 0;

  constructor(private readonly deps: AttentionScoreDeps) {}

  async computeInitialScore(pageTopics: string[]): Promise<number> {
    const topics = pageTopics.length > 0 ? pageTopics : this.deps.getPageTopics();
    const raw = await this.deps.scoreTopics(topics);
    const baseScore = Math.round((raw + 1) / 2 * 100);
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
