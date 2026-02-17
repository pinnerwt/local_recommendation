import type { EmotionScores, ToneProfile } from './types.ts';
import { computeFormality } from './formality-scorer.ts';
import { computeValence } from './sentiment-scorer.ts';
import { computeVerbosity } from './verbosity-scorer.ts';

export function extractDominantEmotions(
  emotions: EmotionScores,
  topK = 3,
): Array<{ label: string; score: number }> {
  return Object.entries(emotions)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .map(([label, score]) => ({ label, score }));
}

export function buildToneProfile(emotions: EmotionScores, text: string): ToneProfile {
  return {
    formality: computeFormality(text),
    verbosity: computeVerbosity(text),
    sentiment: computeValence(emotions),
    emotions,
    dominantEmotions: extractDominantEmotions(emotions),
  };
}
