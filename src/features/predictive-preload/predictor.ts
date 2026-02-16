export interface Prediction {
  url: string;
  title: string;
  confidence: number;
}

export interface PredictionContext {
  currentUrl: string;
  currentTitle: string;
  outgoingLinks: Array<{ url: string; text: string }>;
  pageTopics: string[];
  topicPreferences?: Record<string, number>;
}

export interface PredictorDeps {
  llmPredict: (context: PredictionContext) => Promise<Prediction[]>;
}

const MAX_PREDICTIONS = 3;

export class Predictor {
  constructor(private readonly deps: PredictorDeps) {}

  async predict(context: PredictionContext): Promise<Prediction[]> {
    const rawPredictions = await this.deps.llmPredict(context);

    if (rawPredictions.length === 0) {
      return [];
    }

    const deduped = new Map<string, Prediction>();

    for (const prediction of rawPredictions) {
      if (!prediction.url || prediction.url === context.currentUrl) {
        continue;
      }

      const clamped: Prediction = {
        ...prediction,
        confidence: Math.max(-1, Math.min(1, prediction.confidence)),
      };

      const existing = deduped.get(clamped.url);
      if (!existing || clamped.confidence > existing.confidence) {
        deduped.set(clamped.url, clamped);
      }
    }

    return [...deduped.values()]
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, MAX_PREDICTIONS);
  }
}
