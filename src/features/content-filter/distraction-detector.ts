export interface DistractionDeps {
  onWarn: (message: string) => void;
}

const LOW_SCORE_THRESHOLD = 30;
const HIGH_SCORE_THRESHOLD = 70;
const WARNING_THRESHOLD_MS = 120_000;

export class DistractionDetector {
  private warning = false;

  constructor(private readonly deps: DistractionDeps) {}

  tick(sectionScore: number, elapsedMs: number): void {
    if (sectionScore > HIGH_SCORE_THRESHOLD) {
      this.warning = false;
      return;
    }

    if (sectionScore < LOW_SCORE_THRESHOLD && elapsedMs >= WARNING_THRESHOLD_MS) {
      if (!this.warning) {
        const durationMinutes = Math.floor(elapsedMs / 60_000);
        this.deps.onWarn(
          `You have spent ${durationMinutes} minutes on low-value content. Consider switching to a higher-value section.`,
        );
      }
      this.warning = true;
      return;
    }

    this.warning = false;
  }

  reset(): void {
    this.warning = false;
  }

  isWarning(): boolean {
    return this.warning;
  }
}
