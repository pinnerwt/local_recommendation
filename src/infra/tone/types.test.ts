import { describe, it, expect } from 'bun:test';
import {
  EMOTION_LABELS,
  EmotionScores,
  ToneProfile,
  DEFAULT_EMOTION_SCORES,
  DEFAULT_TONE_PROFILE,
  ToneClassifierDeps,
  TonePreferenceEntry,
} from './types';

describe('Tone Types', () => {
  describe('EMOTION_LABELS', () => {
    it('should be an array of exactly 28 strings', () => {
      expect(Array.isArray(EMOTION_LABELS)).toBe(true);
      expect(EMOTION_LABELS.length).toBe(28);
      expect(EMOTION_LABELS.every((label) => typeof label === 'string')).toBe(
        true,
      );
    });

    it('should contain all go_emotions labels', () => {
      const expectedLabels = [
        'admiration',
        'amusement',
        'anger',
        'annoyance',
        'approval',
        'caring',
        'confusion',
        'curiosity',
        'desire',
        'disappointment',
        'disapproval',
        'disgust',
        'embarrassment',
        'excitement',
        'fear',
        'gratitude',
        'grief',
        'joy',
        'love',
        'nervousness',
        'optimism',
        'pride',
        'realization',
        'relief',
        'remorse',
        'sadness',
        'surprise',
        'neutral',
      ];
      expectedLabels.forEach((label) => {
        expect(EMOTION_LABELS).toContain(label);
      });
    });
  });

  describe('EmotionScores type', () => {
    it('should accept Record<string, number>', () => {
      const scores: EmotionScores = {
        admiration: 0.5,
        joy: 0.8,
        sadness: 0.1,
      };
      expect(typeof scores).toBe('object');
      expect(Object.values(scores).every((v) => typeof v === 'number')).toBe(
        true,
      );
    });
  });

  describe('DEFAULT_EMOTION_SCORES', () => {
    it('should have all 28 emotions with 0 except neutral at 1', () => {
      expect(Object.keys(DEFAULT_EMOTION_SCORES).length).toBe(28);
      expect(DEFAULT_EMOTION_SCORES.neutral).toBe(1);

      EMOTION_LABELS.forEach((label) => {
        if (label === 'neutral') {
          expect(DEFAULT_EMOTION_SCORES[label]).toBe(1);
        } else {
          expect(DEFAULT_EMOTION_SCORES[label]).toBe(0);
        }
      });
    });
  });

  describe('ToneProfile interface', () => {
    it('should have correct shape with formality, verbosity, sentiment, emotions, dominantEmotions', () => {
      const profile: ToneProfile = {
        formality: 0.5,
        verbosity: 0.5,
        sentiment: 0.469,
        emotions: DEFAULT_EMOTION_SCORES,
        dominantEmotions: [],
      };

      expect(profile).toHaveProperty('formality');
      expect(profile).toHaveProperty('verbosity');
      expect(profile).toHaveProperty('sentiment');
      expect(profile).toHaveProperty('emotions');
      expect(profile).toHaveProperty('dominantEmotions');
      expect(profile).not.toHaveProperty('commonPhrases');
    });

    it('should accept numeric formality values in [0, 1]', () => {
      const profile: ToneProfile = {
        formality: 0.8,
        verbosity: 0.3,
        sentiment: 0.8,
        emotions: DEFAULT_EMOTION_SCORES,
        dominantEmotions: [{ label: 'joy', score: 0.9 }],
      };
      expect(typeof profile.formality).toBe('number');
      expect(profile.formality).toBeGreaterThanOrEqual(0);
      expect(profile.formality).toBeLessThanOrEqual(1);
    });

    it('should accept numeric verbosity values in [0, 1]', () => {
      const profile: ToneProfile = {
        formality: 0.2,
        verbosity: 0.7,
        sentiment: 0.2,
        emotions: DEFAULT_EMOTION_SCORES,
        dominantEmotions: [],
      };
      expect(typeof profile.verbosity).toBe('number');
      expect(profile.verbosity).toBeGreaterThanOrEqual(0);
      expect(profile.verbosity).toBeLessThanOrEqual(1);
    });

    it('should accept numeric sentiment values in [0, 1]', () => {
      const profile: ToneProfile = {
        formality: 0.5,
        verbosity: 0.5,
        sentiment: 0.8,
        emotions: DEFAULT_EMOTION_SCORES,
        dominantEmotions: [],
      };
      expect(typeof profile.sentiment).toBe('number');
      expect(profile.sentiment).toBeGreaterThanOrEqual(0);
      expect(profile.sentiment).toBeLessThanOrEqual(1);
    });
  });

  describe('DEFAULT_TONE_PROFILE', () => {
    it('should have correct default shape', () => {
      expect(DEFAULT_TONE_PROFILE).toHaveProperty('formality', 0.5);
      expect(DEFAULT_TONE_PROFILE).toHaveProperty('verbosity', 0.5);
      expect(DEFAULT_TONE_PROFILE).toHaveProperty('sentiment', 0.469);
      expect(DEFAULT_TONE_PROFILE).toHaveProperty('emotions');
      expect(DEFAULT_TONE_PROFILE).toHaveProperty('dominantEmotions');
    });

    it('should have emotions matching DEFAULT_EMOTION_SCORES', () => {
      expect(DEFAULT_TONE_PROFILE.emotions).toEqual(DEFAULT_EMOTION_SCORES);
    });

    it('should have empty dominantEmotions array', () => {
      expect(Array.isArray(DEFAULT_TONE_PROFILE.dominantEmotions)).toBe(true);
      expect(DEFAULT_TONE_PROFILE.dominantEmotions.length).toBe(0);
    });
  });

  describe('ToneClassifierDeps interface', () => {
    it('should have loadModel method returning ClassificationPipeline', () => {
      const deps: ToneClassifierDeps = {
        loadModel: async () => {
          return async (text: string, options?: { top_k: number | null }) => {
            return [{ label: 'joy', score: 0.9 }];
          };
        },
      };

      expect(typeof deps.loadModel).toBe('function');
    });

    it('should support ClassificationPipeline with text and options', async () => {
      const pipeline = async (
        text: string,
        options?: { top_k: number | null },
      ) => {
        return [
          { label: 'joy', score: 0.9 },
          { label: 'sadness', score: 0.1 },
        ];
      };

      const result = await pipeline('hello world', { top_k: 5 });
      expect(Array.isArray(result)).toBe(true);
      expect(result[0]).toHaveProperty('label');
      expect(result[0]).toHaveProperty('score');
    });
  });

  describe('TonePreferenceEntry interface', () => {
    it('should have type, emotions, and timestamp properties', () => {
      const entry: TonePreferenceEntry = {
        type: 'positive',
        emotions: { joy: 0.8, admiration: 0.6 },
        timestamp: Date.now(),
      };

      expect(entry).toHaveProperty('type');
      expect(entry).toHaveProperty('emotions');
      expect(entry).toHaveProperty('timestamp');
    });

    it('should accept positive or negative type', () => {
      const positiveEntry: TonePreferenceEntry = {
        type: 'positive',
        emotions: {},
        timestamp: 0,
      };
      const negativeEntry: TonePreferenceEntry = {
        type: 'negative',
        emotions: {},
        timestamp: 0,
      };

      expect(['positive', 'negative']).toContain(positiveEntry.type);
      expect(['positive', 'negative']).toContain(negativeEntry.type);
    });

    it('should have emotions as Record<string, number>', () => {
      const entry: TonePreferenceEntry = {
        type: 'positive',
        emotions: { joy: 0.5, sadness: 0.2 },
        timestamp: 1234567890,
      };

      expect(typeof entry.emotions).toBe('object');
      expect(Object.values(entry.emotions).every((v) => typeof v === 'number')).toBe(
        true,
      );
    });

    it('should have timestamp as number', () => {
      const entry: TonePreferenceEntry = {
        type: 'negative',
        emotions: {},
        timestamp: Date.now(),
      };

      expect(typeof entry.timestamp).toBe('number');
    });
  });
});
