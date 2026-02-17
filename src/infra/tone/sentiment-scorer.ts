import type { EmotionScores } from './types.ts';
import { EMOTION_VALENCE, EMOTION_INTENSITY } from './vad-constants.ts';

const NEUTRAL_VALENCE = 0.469;

/**
 * Compute sentiment as VAD-weighted valence.
 * Formula: Σ(score × valence × intensity) / Σ(score × intensity)
 * Fallback: 0.469 (neutral) when all scores are 0.
 */
export function computeValence(emotions: EmotionScores): number {
  let numerator = 0;
  let denominator = 0;

  for (const [label, score] of Object.entries(emotions)) {
    if (score <= 0) continue;
    const valence = EMOTION_VALENCE[label] ?? NEUTRAL_VALENCE;
    const intensity = EMOTION_INTENSITY[label] ?? 0.5;
    numerator += score * valence * intensity;
    denominator += score * intensity;
  }

  if (denominator === 0) return NEUTRAL_VALENCE;
  return numerator / denominator;
}
