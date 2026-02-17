/**
 * NRC VAD Lexicon v2.1 valence scores for all 28 go_emotions labels.
 * Scale: 0 = most negative, 1 = most positive.
 */
export const EMOTION_VALENCE: Record<string, number> = {
  admiration: 0.845,
  amusement: 0.871,
  anger: 0.167,
  annoyance: 0.184,
  approval: 0.786,
  caring: 0.831,
  confusion: 0.275,
  curiosity: 0.680,
  desire: 0.700,
  disappointment: 0.125,
  disapproval: 0.194,
  disgust: 0.104,
  embarrassment: 0.148,
  excitement: 0.850,
  fear: 0.073,
  gratitude: 0.875,
  grief: 0.059,
  joy: 0.980,
  love: 0.922,
  nervousness: 0.153,
  optimism: 0.839,
  pride: 0.773,
  realization: 0.600,
  relief: 0.770,
  remorse: 0.200,
  sadness: 0.052,
  surprise: 0.600,
  neutral: 0.469,
};

/**
 * Plutchik intensity hierarchy for all 28 go_emotions labels.
 * Scale: primary emotions ~1.0, secondary ~0.7, tertiary ~0.4.
 */
export const EMOTION_INTENSITY: Record<string, number> = {
  love: 1.0,
  joy: 0.9,
  gratitude: 0.85,
  admiration: 0.75,
  excitement: 0.85,
  amusement: 0.7,
  approval: 0.5,
  caring: 0.7,
  desire: 0.7,
  optimism: 0.7,
  pride: 0.65,
  relief: 0.6,
  curiosity: 0.6,
  realization: 0.4,
  surprise: 0.5,
  anger: 0.9,
  disgust: 0.85,
  fear: 0.85,
  sadness: 0.85,
  grief: 1.0,
  annoyance: 0.5,
  disappointment: 0.6,
  disapproval: 0.5,
  embarrassment: 0.5,
  nervousness: 0.6,
  remorse: 0.6,
  confusion: 0.4,
  neutral: 0.1,
};
