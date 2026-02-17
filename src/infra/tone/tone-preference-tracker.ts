import type { TonePreferenceEntry, EmotionScores } from './types.ts';

const HALF_LIFE_MS = 90 * 24 * 60 * 60 * 1000;

export interface TonePreferenceTrackerPersistenceDeps {
  get: (storeName: 'emotionPreferences', key: string) => Promise<unknown | undefined>;
  put: (storeName: 'emotionPreferences', record: unknown) => Promise<unknown>;
}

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

  async save(deps: TonePreferenceTrackerPersistenceDeps): Promise<void> {
    await deps.put('emotionPreferences', {
      id: 'trackerEntries',
      entries: this.entries,
      timestamp: Date.now(),
    });
  }

  async load(deps: TonePreferenceTrackerPersistenceDeps): Promise<void> {
    const record = await deps.get('emotionPreferences', 'trackerEntries');
    if (!record) return;
    const data = record as { entries?: TonePreferenceEntry[] };
    if (Array.isArray(data.entries)) {
      this.entries = data.entries;
    }
  }
}
