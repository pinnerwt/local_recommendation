import type { EmotionScores, ToneProfile } from './types.ts';

export const POSITIVE_EMOTIONS = [
  'admiration', 'amusement', 'approval', 'caring',
  'desire', 'excitement', 'gratitude', 'joy', 'love',
  'optimism', 'pride', 'relief',
] as const;

export const NEGATIVE_EMOTIONS = [
  'anger', 'annoyance', 'disappointment', 'disapproval', 'disgust',
  'embarrassment', 'fear', 'grief', 'nervousness', 'remorse', 'sadness',
] as const;

function sumScores(emotions: EmotionScores, keys: readonly string[]): number {
  let total = 0;
  for (const key of keys) {
    total += emotions[key] ?? 0;
  }
  return total;
}

export function deriveFormality(emotions: EmotionScores): 'formal' | 'casual' | 'mixed' {
  if ((emotions['neutral'] ?? 0) > 0.5) return 'formal';

  const nonNeutral = Object.entries(emotions)
    .filter(([label]) => label !== 'neutral')
    .map(([, score]) => score)
    .sort((a, b) => b - a);

  const top3Sum = nonNeutral.slice(0, 3).reduce((sum, s) => sum + s, 0);
  if (top3Sum > 1.0) return 'casual';

  return 'mixed';
}

export function deriveSentiment(emotions: EmotionScores): 'positive' | 'neutral' | 'critical' {
  const positiveSum = sumScores(emotions, POSITIVE_EMOTIONS);
  const negativeSum = sumScores(emotions, NEGATIVE_EMOTIONS);

  if (positiveSum > negativeSum * 1.5) return 'positive';
  if (negativeSum > positiveSum * 1.5) return 'critical';
  return 'neutral';
}

export function deriveVerbosity(text: string): 'concise' | 'detailed' | 'mixed' {
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  if (sentences.length === 0) return 'concise';

  let totalWords = 0;
  for (const sentence of sentences) {
    totalWords += sentence.trim().split(/\s+/).filter((w) => w.length > 0).length;
  }
  const avgWordsPerSentence = totalWords / sentences.length;

  if (avgWordsPerSentence < 15) return 'concise';
  if (avgWordsPerSentence > 25) return 'detailed';
  return 'mixed';
}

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
    formality: deriveFormality(emotions),
    verbosity: deriveVerbosity(text),
    sentiment: deriveSentiment(emotions),
    emotions,
    dominantEmotions: extractDominantEmotions(emotions),
  };
}
