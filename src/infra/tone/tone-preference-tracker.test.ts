import { describe, it, expect, beforeEach, mock } from 'bun:test';
import type { TonePreferenceEntry } from './types.ts';
import { TonePreferenceTracker, type TonePreferenceTrackerPersistenceDeps } from './tone-preference-tracker.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const HALF_LIFE_MS = 90 * DAY_MS;

describe('TonePreferenceTracker', () => {
  let tracker: TonePreferenceTracker;
  const now = Date.now();

  beforeEach(() => {
    tracker = new TonePreferenceTracker();
  });

  it('record adds entry to internal list', () => {
    const entry: TonePreferenceEntry = {
      type: 'positive',
      emotions: { joy: 0.8 },
      timestamp: now,
    };

    tracker.record(entry);

    expect(tracker.getEntries()).toHaveLength(1);
    expect(tracker.getEntries()[0]).toEqual(entry);
  });

  it('getEntries returns copy, not reference', () => {
    tracker.record({ type: 'positive', emotions: { joy: 0.5 }, timestamp: now });

    const entries1 = tracker.getEntries();
    const entries2 = tracker.getEntries();

    expect(entries1).not.toBe(entries2);
    expect(entries1).toEqual(entries2);
  });

  it('getDecayedWeight returns 1.0 for current timestamp', () => {
    const entry: TonePreferenceEntry = {
      type: 'positive',
      emotions: { joy: 0.8 },
      timestamp: now,
    };

    expect(tracker.getDecayedWeight(entry, now)).toBeCloseTo(1.0, 5);
  });

  it('getDecayedWeight returns ~0.5 for 90-day-old entry', () => {
    const entry: TonePreferenceEntry = {
      type: 'positive',
      emotions: { joy: 0.8 },
      timestamp: now - HALF_LIFE_MS,
    };

    expect(tracker.getDecayedWeight(entry, now)).toBeCloseTo(0.5, 2);
  });

  it('getDecayedWeight returns ~0.25 for 180-day-old entry', () => {
    const entry: TonePreferenceEntry = {
      type: 'positive',
      emotions: { joy: 0.8 },
      timestamp: now - 2 * HALF_LIFE_MS,
    };

    expect(tracker.getDecayedWeight(entry, now)).toBeCloseTo(0.25, 2);
  });

  it('getEmotionScores returns empty object for no entries', () => {
    expect(tracker.getEmotionScores(now)).toEqual({});
  });

  it('getEmotionScores — positive entries contribute positive weight', () => {
    tracker.record({
      type: 'positive',
      emotions: { joy: 0.8, optimism: 0.5 },
      timestamp: now,
    });

    const scores = tracker.getEmotionScores(now);

    expect(scores.joy).toBeCloseTo(0.8, 5);
    expect(scores.optimism).toBeCloseTo(0.5, 5);
  });

  it('getEmotionScores — negative entries contribute negative weight', () => {
    tracker.record({
      type: 'negative',
      emotions: { anger: 0.9, annoyance: 0.6 },
      timestamp: now,
    });

    const scores = tracker.getEmotionScores(now);

    expect(scores.anger).toBeCloseTo(-0.9, 5);
    expect(scores.annoyance).toBeCloseTo(-0.6, 5);
  });

  it('getEmotionScores combines multiple entries with decay', () => {
    tracker.record({
      type: 'positive',
      emotions: { joy: 1.0 },
      timestamp: now - HALF_LIFE_MS,
    });
    tracker.record({
      type: 'positive',
      emotions: { joy: 1.0 },
      timestamp: now,
    });

    const scores = tracker.getEmotionScores(now);

    // 0.5 * 1.0 (90-day old) + 1.0 * 1.0 (current) = 1.5
    expect(scores.joy).toBeCloseTo(1.5, 2);
  });

  it('getEmotionScores — recent entries outweigh older ones', () => {
    tracker.record({
      type: 'positive',
      emotions: { curiosity: 1.0 },
      timestamp: now - 2 * HALF_LIFE_MS,
    });
    tracker.record({
      type: 'negative',
      emotions: { curiosity: 1.0 },
      timestamp: now,
    });

    const scores = tracker.getEmotionScores(now);

    // 0.25 * 1.0 (old positive) + (-1.0 * 1.0) (recent negative) = -0.75
    expect(scores.curiosity).toBeCloseTo(-0.75, 2);
  });

  describe('save / load persistence', () => {
    function createMockDeps(): TonePreferenceTrackerPersistenceDeps & { store: Map<string, unknown> } {
      const store = new Map<string, unknown>();
      return {
        store,
        get: mock(async (_storeName: 'emotionPreferences', key: string) => store.get(key)),
        put: mock(async (_storeName: 'emotionPreferences', record: unknown) => {
          const rec = record as { id: string };
          store.set(rec.id, record);
          return record;
        }),
      };
    }

    it('save persists entries to storage', async () => {
      const deps = createMockDeps();
      tracker.record({ type: 'positive', emotions: { joy: 0.8 }, timestamp: now });

      await tracker.save(deps);

      expect(deps.put).toHaveBeenCalledTimes(1);
      const stored = deps.store.get('trackerEntries') as { entries: TonePreferenceEntry[] };
      expect(stored.entries).toHaveLength(1);
      expect(stored.entries[0]!.emotions.joy).toBe(0.8);
    });

    it('load restores entries from storage', async () => {
      const deps = createMockDeps();
      tracker.record({ type: 'positive', emotions: { joy: 0.8 }, timestamp: now });
      tracker.record({ type: 'negative', emotions: { anger: 0.5 }, timestamp: now });
      await tracker.save(deps);

      const newTracker = new TonePreferenceTracker();
      await newTracker.load(deps);

      expect(newTracker.getEntries()).toHaveLength(2);
      const scores = newTracker.getEmotionScores(now);
      expect(scores.joy).toBeCloseTo(0.8, 5);
      expect(scores.anger).toBeCloseTo(-0.5, 5);
    });

    it('load on empty storage leaves tracker empty', async () => {
      const deps = createMockDeps();
      await tracker.load(deps);

      expect(tracker.getEntries()).toHaveLength(0);
      expect(tracker.getEmotionScores(now)).toEqual({});
    });

    it('round-trip preserves emotion scores', async () => {
      const deps = createMockDeps();
      tracker.record({ type: 'positive', emotions: { curiosity: 0.9, joy: 0.4 }, timestamp: now - DAY_MS });
      tracker.record({ type: 'negative', emotions: { anger: 0.7 }, timestamp: now });

      const scoresBefore = tracker.getEmotionScores(now);
      await tracker.save(deps);

      const restored = new TonePreferenceTracker();
      await restored.load(deps);
      const scoresAfter = restored.getEmotionScores(now);

      expect(scoresAfter.curiosity).toBeCloseTo(scoresBefore.curiosity!, 5);
      expect(scoresAfter.joy).toBeCloseTo(scoresBefore.joy!, 5);
      expect(scoresAfter.anger).toBeCloseTo(scoresBefore.anger!, 5);
    });
  });
});
