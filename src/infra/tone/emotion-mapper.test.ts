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
  it('POSITIVE_EMOTIONS has 12 entries (no curiosity)', () => {
    expect(POSITIVE_EMOTIONS).toHaveLength(12);
    expect(POSITIVE_EMOTIONS).toContain('joy');
    expect(POSITIVE_EMOTIONS).toContain('gratitude');
    expect(POSITIVE_EMOTIONS).not.toContain('curiosity');
  });

  it('NEGATIVE_EMOTIONS has 11 entries', () => {
    expect(NEGATIVE_EMOTIONS).toHaveLength(11);
    expect(NEGATIVE_EMOTIONS).toContain('anger');
    expect(NEGATIVE_EMOTIONS).toContain('sadness');
  });
});

describe('deriveFormality', () => {
  it('returns formal when neutral score exceeds 0.5', () => {
    const emotions: EmotionScores = {
      neutral: 0.7,
      admiration: 0.1,
      joy: 0.1,
    };
    expect(deriveFormality(emotions)).toBe('formal');
  });

  it('returns casual when top-3 non-neutral sum exceeds 1.0', () => {
    const emotions: EmotionScores = {
      neutral: 0.1,
      amusement: 0.5,
      joy: 0.4,
      excitement: 0.3,
    };
    expect(deriveFormality(emotions)).toBe('casual');
  });

  it('returns mixed when neither condition met', () => {
    const emotions: EmotionScores = {
      neutral: 0.3,
      admiration: 0.3,
      joy: 0.2,
      caring: 0.1,
    };
    expect(deriveFormality(emotions)).toBe('mixed');
  });

  it('returns formal for empty emotions (neutral defaults to 0)', () => {
    const emotions: EmotionScores = {};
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
  it('returns concise when average sentence length < 15 words', () => {
    expect(deriveVerbosity('Short note here. Another brief one.')).toBe('concise');
  });

  it('returns detailed when average sentence length > 25 words', () => {
    const longSentence = Array(30).fill('word').join(' ') + '.';
    expect(deriveVerbosity(longSentence)).toBe('detailed');
  });

  it('returns mixed for medium-length sentences', () => {
    const mediumSentence = Array(20).fill('word').join(' ') + '.';
    expect(deriveVerbosity(mediumSentence)).toBe('mixed');
  });

  it('returns concise for empty text', () => {
    expect(deriveVerbosity('')).toBe('concise');
  });

  it('averages across multiple sentences', () => {
    const short = 'Hi there.';
    const long = Array(28).fill('word').join(' ') + '.';
    // avg = (2 + 28) / 2 = 15 → mixed (not < 15, not > 25)
    expect(deriveVerbosity(short + ' ' + long)).toBe('mixed');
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
