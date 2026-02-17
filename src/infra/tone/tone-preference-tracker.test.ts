import { describe, it, expect, beforeEach } from 'bun:test';
import type { TonePreferenceEntry } from './types.ts';
import { TonePreferenceTracker } from './tone-preference-tracker.ts';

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
});
