import { describe, it, expect } from 'bun:test';
import type { EmotionScores } from './types.ts';
import {
  POSITIVE_EMOTIONS,
  NEGATIVE_EMOTIONS,
  deriveFormality,
  deriveSentiment,
  deriveVerbosity,
  extractDominantEmotions,
  buildToneProfile,
} from './emotion-mapper.ts';

describe('POSITIVE_EMOTIONS / NEGATIVE_EMOTIONS constants', () => {
  it('POSITIVE_EMOTIONS has 13 entries', () => {
    expect(POSITIVE_EMOTIONS).toHaveLength(13);
    expect(POSITIVE_EMOTIONS).toContain('joy');
    expect(POSITIVE_EMOTIONS).toContain('gratitude');
  });

  it('NEGATIVE_EMOTIONS has 11 entries', () => {
    expect(NEGATIVE_EMOTIONS).toHaveLength(11);
    expect(NEGATIVE_EMOTIONS).toContain('anger');
    expect(NEGATIVE_EMOTIONS).toContain('sadness');
  });
});

describe('deriveFormality', () => {
  it('returns formal for professional emotion mix', () => {
    const emotions: EmotionScores = {
      admiration: 0.8,
      approval: 0.7,
      gratitude: 0.6,
      realization: 0.4,
      caring: 0.3,
    };
    expect(deriveFormality(emotions)).toBe('formal');
  });

  it('returns casual for fun emotion mix', () => {
    const emotions: EmotionScores = {
      amusement: 0.9,
      joy: 0.8,
      excitement: 0.7,
      surprise: 0.5,
      love: 0.4,
    };
    expect(deriveFormality(emotions)).toBe('casual');
  });

  it('returns mixed when balanced', () => {
    const emotions: EmotionScores = {
      admiration: 0.5,
      approval: 0.3,
      amusement: 0.5,
      joy: 0.3,
    };
    expect(deriveFormality(emotions)).toBe('mixed');
  });
});

describe('deriveSentiment', () => {
  it('returns positive for happy emotions', () => {
    const emotions: EmotionScores = {
      joy: 0.9,
      optimism: 0.7,
      gratitude: 0.6,
      admiration: 0.5,
    };
    expect(deriveSentiment(emotions)).toBe('positive');
  });

  it('returns critical for negative emotions', () => {
    const emotions: EmotionScores = {
      anger: 0.9,
      annoyance: 0.7,
      disappointment: 0.6,
      disapproval: 0.5,
      disgust: 0.4,
    };
    expect(deriveSentiment(emotions)).toBe('critical');
  });

  it('returns neutral when balanced', () => {
    const emotions: EmotionScores = {
      joy: 0.5,
      anger: 0.5,
    };
    expect(deriveSentiment(emotions)).toBe('neutral');
  });
});

describe('deriveVerbosity', () => {
  it('returns concise for short text', () => {
    expect(deriveVerbosity('Short note.')).toBe('concise');
  });

  it('returns detailed for long text', () => {
    const longText = 'x'.repeat(501);
    expect(deriveVerbosity(longText)).toBe('detailed');
  });

  it('returns mixed for medium text', () => {
    const mediumText = 'x'.repeat(250);
    expect(deriveVerbosity(mediumText)).toBe('mixed');
  });
});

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
  it('produces valid ToneProfile', () => {
    const emotions: EmotionScores = {
      joy: 0.9,
      optimism: 0.6,
      admiration: 0.3,
    };

    const profile = buildToneProfile(emotions, 'Short text');

    expect(profile.formality).toBeDefined();
    expect(profile.verbosity).toBe('concise');
    expect(profile.sentiment).toBeDefined();
    expect(profile.emotions).toBe(emotions);
    expect(profile.dominantEmotions).toHaveLength(3);
    expect(profile.dominantEmotions[0]!.label).toBe('joy');
  });
});
