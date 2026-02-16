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
  scoreText: (text: string) => Promise<number>;
}

const MAX_PREDICTIONS = 3;
const MIN_LINK_TEXT_LENGTH = 8;

const GENERIC_ANCHORS = new Set([
  'read more',
  'click here',
  'learn more',
  'see more',
  'view all',
  'next',
  'previous',
  '→',
  '←',
]);

export class Predictor {
  constructor(private readonly deps: PredictorDeps) {}

  async predict(context: PredictionContext): Promise<Prediction[]> {
    const filtered = context.outgoingLinks.filter((link) => {
      const trimmed = link.text.trim();
      if (trimmed.length < MIN_LINK_TEXT_LENGTH) return false;
      if (GENERIC_ANCHORS.has(trimmed.toLowerCase())) return false;
      return true;
    });

    if (filtered.length === 0) return [];

    const deduped = new Map<string, Prediction>();

    for (let i = 0; i < filtered.length; i++) {
      const link = filtered[i]!;
      if (!link.url || link.url === context.currentUrl) continue;

      const raw = await this.deps.scoreText(link.text);
      const confidence = Math.max(-1, Math.min(1, raw));

      const prediction: Prediction = {
        url: link.url,
        title: link.text,
        confidence,
      };

      const existing = deduped.get(link.url);
      if (!existing || confidence > existing.confidence) {
        deduped.set(link.url, prediction);
      }
    }

    return [...deduped.values()]
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, MAX_PREDICTIONS);
  }
}
