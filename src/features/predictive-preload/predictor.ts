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
  embedTexts: (texts: string[]) => Promise<number[][]>;
  scoreTopics: (topics: string[]) => Promise<number>;
}

const MAX_PREDICTIONS = 3;
const MIN_LINK_TEXT_LENGTH = 8;
const W_PAGE = 0.6;
const W_PREF = 0.4;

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

function dotProduct(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

function meanEmbedding(embeddings: number[][]): number[] {
  if (embeddings.length === 0) return [];
  const dim = embeddings[0]!.length;
  const result = new Array<number>(dim).fill(0);
  for (const emb of embeddings) {
    for (let i = 0; i < dim; i++) result[i] = result[i]! + emb[i]!;
  }
  for (let i = 0; i < dim; i++) result[i] = result[i]! / embeddings.length;
  return result;
}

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

    let avgCluster: number[] = [];
    if (context.pageTopics.length > 0) {
      const topicEmbeddings = await this.deps.embedTexts(context.pageTopics);
      avgCluster = meanEmbedding(topicEmbeddings);
    }

    const linkTexts = filtered.map((l) => l.text);
    const linkEmbeddings = await this.deps.embedTexts(linkTexts);

    const prefRaw = await this.deps.scoreTopics(context.pageTopics);
    const normalizedPref = Math.max(0, Math.min(1, (prefRaw + 1) / 2));

    const deduped = new Map<string, Prediction>();

    for (let i = 0; i < filtered.length; i++) {
      const link = filtered[i]!;
      if (!link.url || link.url === context.currentUrl) continue;

      const pageSimilarity = avgCluster.length > 0
        ? dotProduct(linkEmbeddings[i]!, avgCluster)
        : 0;

      const raw = W_PAGE * pageSimilarity + W_PREF * normalizedPref;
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
