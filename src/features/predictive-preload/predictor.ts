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
}

export interface PredictorDeps {
  llmPredict: (context: PredictionContext) => Promise<Prediction[]>;
  getHistory: () => Promise<Array<{ url: string; title: string }>>;
}

const MAX_PREDICTIONS = 3;

export class Predictor {
  constructor(private readonly deps: PredictorDeps) {}

  async predict(context: PredictionContext): Promise<Prediction[]> {
    const [rawPredictions, history] = await Promise.all([
      this.deps.llmPredict(context),
      this.deps.getHistory(),
    ]);

    if (rawPredictions.length === 0) {
      return [];
    }

    const historyUrls = new Set(history.map((item) => item.url));
    const outgoingUrls = new Set(context.outgoingLinks.map((link) => link.url));
    const deduped = new Map<string, Prediction>();

    for (const prediction of rawPredictions) {
      if (!prediction.url || prediction.url === context.currentUrl) {
        continue;
      }

      const boostedConfidence =
        prediction.confidence +
        (outgoingUrls.has(prediction.url) ? 0.05 : 0) +
        (historyUrls.has(prediction.url) ? 0.02 : 0);

      const normalized: Prediction = {
        ...prediction,
        confidence: Math.max(0, Math.min(1, boostedConfidence)),
      };

      const existing = deduped.get(normalized.url);
      if (!existing || normalized.confidence > existing.confidence) {
        deduped.set(normalized.url, normalized);
      }
    }

    return [...deduped.values()]
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, MAX_PREDICTIONS);
  }
}
