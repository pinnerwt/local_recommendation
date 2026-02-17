import type { EmotionScores, ClassificationPipeline, ToneClassifierDeps } from './types.ts';
import { DEFAULT_EMOTION_SCORES } from './types.ts';
import { createLogger } from '../logging/logger.ts';

const log = createLogger('tone:classifier');

export interface LocalToneClassifier {
  classify(text: string): Promise<EmotionScores>;
  isReady(): boolean;
  initialize(): Promise<void>;
}

export function createLocalToneClassifier(deps: ToneClassifierDeps): LocalToneClassifier {
  let pipeline: ClassificationPipeline | null = null;
  let initPromise: Promise<void> | null = null;

  async function initialize(): Promise<void> {
    if (pipeline) return;
    if (initPromise) {
      await initPromise;
      return;
    }
    initPromise = deps.loadModel().then((loaded) => {
      pipeline = loaded;
    });
    await initPromise;
  }

  async function classify(text: string): Promise<EmotionScores> {
    try {
      if (!pipeline) await initialize();
      const results = await pipeline!(text, { top_k: null });
      const scores: EmotionScores = {};
      for (const { label, score } of results) {
        scores[label] = score;
      }
      return scores;
    } catch (err) {
      log.error('classification failed', err);
      return { ...DEFAULT_EMOTION_SCORES };
    }
  }

  function isReady(): boolean {
    return pipeline !== null;
  }

  return { classify, isReady, initialize };
}
