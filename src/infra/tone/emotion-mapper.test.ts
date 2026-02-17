import { describe, it, expect } from 'bun:test';
import type { EmotionScores } from './types.ts';
import {
  extractDominantEmotions,
  buildToneProfile,
} from './emotion-mapper.ts';

describe('extractDominantEmotions', () => {
  it('returns top 3 by default', () => {
    const emotions: EmotionScores = {
      joy: 0.9,
      optimism: 0.7,
      admiration: 0.5,
      caring: 0.3,
      neutral: 0.1,
    };

    const result = extractDominantEmotions(emotions);

    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ label: 'joy', score: 0.9 });
    expect(result[1]).toEqual({ label: 'optimism', score: 0.7 });
    expect(result[2]).toEqual({ label: 'admiration', score: 0.5 });
  });

  it('filters out zero scores', () => {
    const emotions: EmotionScores = {
      joy: 0.8,
      neutral: 0,
      anger: 0,
    };

    const result = extractDominantEmotions(emotions);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({ label: 'joy', score: 0.8 });
  });

  it('respects custom topK', () => {
    const emotions: EmotionScores = {
      joy: 0.9,
      optimism: 0.7,
      admiration: 0.5,
    };

    const result = extractDominantEmotions(emotions, 1);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({ label: 'joy', score: 0.9 });
  });
});

describe('buildToneProfile', () => {
  it('produces valid ToneProfile with numeric fields', () => {
    const emotions: EmotionScores = {
      joy: 0.9,
      optimism: 0.6,
      admiration: 0.3,
    };

    const profile = buildToneProfile(emotions, 'Short text');

    expect(typeof profile.formality).toBe('number');
    expect(typeof profile.verbosity).toBe('number');
    expect(typeof profile.sentiment).toBe('number');
    expect(profile.emotions).toBe(emotions);
    expect(profile.dominantEmotions).toHaveLength(3);
    expect(profile.dominantEmotions[0]!.label).toBe('joy');
  });

  it('joy-dominated sentiment > 0.8', () => {
    const emotions: EmotionScores = { joy: 0.9, neutral: 0.1 };
    const profile = buildToneProfile(emotions, 'Hello');
    expect(profile.sentiment).toBeGreaterThan(0.8);
  });

  it('short text verbosity is low', () => {
    const emotions: EmotionScores = { neutral: 0.5 };
    const profile = buildToneProfile(emotions, 'Hi.');
    expect(profile.verbosity).toBeLessThan(0.2);
  });
});
