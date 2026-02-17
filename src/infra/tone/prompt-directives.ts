/**
 * Maps formality score (0-1) to a categorical directive for LLM prompts.
 * Thresholds: < 0.4 casual, < 0.7 balanced, >= 0.7 formal
 */
export function formalityDirective(score: number): string {
  if (score < 0.4) {
    return 'Casual tone: use conversational language, contractions, and a relaxed style';
  }
  if (score < 0.7) {
    return 'Balanced tone: mix professional clarity with approachable, natural phrasing';
  }
  return 'Formal tone: use precise vocabulary, complete sentences, and professional structure';
}

/**
 * Maps sentiment score (0-1) to a categorical directive for LLM prompts.
 * Thresholds: < 0.35 critical, < 0.65 neutral, >= 0.65 warm
 */
export function sentimentDirective(score: number): string {
  if (score < 0.35) {
    return 'Critical sentiment: maintain a direct, analytical, and constructively critical voice';
  }
  if (score < 0.65) {
    return 'Neutral sentiment: keep an objective, even-handed, and matter-of-fact perspective';
  }
  return 'Warm sentiment: express positivity, encouragement, and genuine supportiveness';
}

/**
 * Maps verbosity score (0-1) to a categorical directive for LLM prompts.
 * Thresholds: < 0.3 concise, < 0.6 moderate, >= 0.6 detailed
 */
export function verbosityDirective(score: number): string {
  if (score < 0.3) {
    return 'Concise style: keep responses brief, direct, and to the point without elaboration';
  }
  if (score < 0.6) {
    return 'Moderate detail: provide clear explanations with enough context but avoid over-explaining';
  }
  return 'Detailed style: give thorough explanations, examples, and comprehensive coverage of the topic';
}
