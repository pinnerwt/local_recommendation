import type { TonePreferenceEntry, EmotionScores } from './types.ts';

const HALF_LIFE_MS = 90 * 24 * 60 * 60 * 1000;

export class TonePreferenceTracker {
  private entries: TonePreferenceEntry[] = [];

  record(entry: TonePreferenceEntry): void {
    this.entries.push(entry);
  }

  getEntries(): ReadonlyArray<TonePreferenceEntry> {
    return [...this.entries];
  }

  getDecayedWeight(entry: TonePreferenceEntry, now: number): number {
    const ageMs = now - entry.timestamp;
    return Math.pow(0.5, ageMs / HALF_LIFE_MS);
  }

  getEmotionScores(now: number): EmotionScores {
    const scores: Record<string, number> = {};

    for (const entry of this.entries) {
      const weight = this.getDecayedWeight(entry, now);
      const signedWeight = entry.type === 'positive' ? weight : -weight;

      for (const [emotion, score] of Object.entries(entry.emotions)) {
        scores[emotion] = (scores[emotion] ?? 0) + signedWeight * score;
      }
    }

    return scores;
  }
}
