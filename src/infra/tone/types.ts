/**
 * Array of all 28 go_emotions labels used for emotion classification.
 * These represent the complete set of emotions that can be detected in text.
 */
export const EMOTION_LABELS: readonly string[] = [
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

/**
 * Type representing emotion scores for all 28 emotions.
 * Each emotion maps to a numerical score (typically 0-1 range).
 */
export type EmotionScores = Record<string, number>;

/**
 * Default emotion scores with all emotions at 0 except neutral at 1.
 * Used as the baseline when no emotions are detected.
 */
export const DEFAULT_EMOTION_SCORES: EmotionScores = {
  admiration: 0,
  amusement: 0,
  anger: 0,
  annoyance: 0,
  approval: 0,
  caring: 0,
  confusion: 0,
  curiosity: 0,
  desire: 0,
  disappointment: 0,
  disapproval: 0,
  disgust: 0,
  embarrassment: 0,
  excitement: 0,
  fear: 0,
  gratitude: 0,
  grief: 0,
  joy: 0,
  love: 0,
  nervousness: 0,
  optimism: 0,
  pride: 0,
  realization: 0,
  relief: 0,
  remorse: 0,
  sadness: 0,
  surprise: 0,
  neutral: 1,
};

/**
 * Represents the complete tone profile of a text.
 * Includes formality level, verbosity, sentiment, and detected emotions.
 */
export interface ToneProfile {
  /** 0 = casual, 1 = formal */
  formality: number;
  /** 0 = concise, 1 = verbose */
  verbosity: number;
  /** 0 = negative, 1 = positive */
  sentiment: number;
  emotions: EmotionScores;
  dominantEmotions: Array<{ label: string; score: number }>;
}

/**
 * Default tone profile with neutral settings and baseline emotions.
 * Used as the starting point for tone analysis.
 */
export const DEFAULT_TONE_PROFILE: ToneProfile = {
  formality: 0.5,
  verbosity: 0.5,
  sentiment: 0.469,
  emotions: DEFAULT_EMOTION_SCORES,
  dominantEmotions: [],
};

/**
 * Classification pipeline type for emotion detection.
 * Takes text and optional parameters, returns array of emotion predictions.
 */
export type ClassificationPipeline = (
  text: string,
  options?: { top_k: number | null },
) => Promise<Array<{ label: string; score: number }>>;

/**
 * Dependencies for the tone classifier.
 * Provides the model loading capability for emotion classification.
 */
export interface ToneClassifierDeps {
  /** Loads and returns the classification pipeline for emotion detection */
  loadModel: () => Promise<ClassificationPipeline>;
}

/**
 * Represents a user's tone preference entry.
 * Tracks positive or negative feedback on specific emotion patterns.
 */
export interface TonePreferenceEntry {
  /** Type of preference: positive (liked) or negative (disliked) */
  type: 'positive' | 'negative';
  /** Emotion scores associated with this preference */
  emotions: Record<string, number>;
  /** Timestamp when this preference was recorded (milliseconds since epoch) */
  timestamp: number;
}
