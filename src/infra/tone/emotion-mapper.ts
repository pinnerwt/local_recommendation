import type { EmotionScores, ToneProfile } from './types.ts';

export const POSITIVE_EMOTIONS = [
  'admiration', 'amusement', 'approval', 'caring', 'curiosity',
  'desire', 'excitement', 'gratitude', 'joy', 'love',
  'optimism', 'pride', 'relief',
] as const;

export const NEGATIVE_EMOTIONS = [
  'anger', 'annoyance', 'disappointment', 'disapproval', 'disgust',
  'embarrassment', 'fear', 'grief', 'nervousness', 'remorse', 'sadness',
] as const;

const FORMAL_EMOTIONS = ['admiration', 'approval', 'gratitude', 'realization', 'caring'];
const CASUAL_EMOTIONS = ['amusement', 'joy', 'excitement', 'surprise', 'love'];

function sumScores(emotions: EmotionScores, keys: readonly string[]): number {
  let total = 0;
  for (const key of keys) {
    total += emotions[key] ?? 0;
  }
  return total;
}

export function deriveFormality(emotions: EmotionScores): 'formal' | 'casual' | 'mixed' {
  const formalSum = sumScores(emotions, FORMAL_EMOTIONS);
  const casualSum = sumScores(emotions, CASUAL_EMOTIONS);

  if (formalSum > casualSum * 1.2) return 'formal';
  if (casualSum > formalSum * 1.2) return 'casual';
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
  if (text.length < 100) return 'concise';
  if (text.length > 500) return 'detailed';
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
