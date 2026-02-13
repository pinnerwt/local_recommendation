export interface FeedbackEntry {
  type: 'positive' | 'negative';
  topics: string[];
  timestamp: number;
}

const HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000;

export class FeedbackTracker {
  private entries: FeedbackEntry[] = [];

  record(entry: FeedbackEntry): void {
    this.entries.push(entry);
  }

  getEntries(): ReadonlyArray<FeedbackEntry> {
    return [...this.entries];
  }

  getDecayedWeight(entry: FeedbackEntry, now: number): number {
    const ageMs = now - entry.timestamp;
    return Math.pow(0.5, ageMs / HALF_LIFE_MS);
  }

  getTopicScores(now: number): Record<string, number> {
    const scores: Record<string, number> = {};

    for (const entry of this.entries) {
      const weight = this.getDecayedWeight(entry, now);
      const signedWeight = entry.type === 'positive' ? weight : -weight;

      for (const topic of entry.topics) {
        scores[topic] = (scores[topic] ?? 0) + signedWeight;
      }
    }

    return scores;
  }
}
