import { denseCosineSimilarity } from '../../infra/recommendation/topic-preference-store.ts';

export interface PageTopicExtractorDeps {
  getTextContent: () => string;
  getContentSelector: () => string | null;
  getStripSelectors: () => string[];
}

export interface PageTopicExtractor {
  extractCandidates(): string[];
}

export interface EmbeddingPageTopicExtractorDeps extends PageTopicExtractorDeps {
  embed: (texts: string[]) => Promise<number[][]>;
}

export interface EmbeddingPageTopicExtractor extends PageTopicExtractor {
  extractTopics(): Promise<string[]>;
  extractTopicClusters(): Promise<Array<{ label: string; embedding: number[] }>>;
}

const MAX_INPUT_LENGTH = 5000;
const MAX_CANDIDATES = 20;
const MIN_TOKEN_LENGTH = 4;
const CLUSTER_THRESHOLD = 0.7;
const MAX_TOPICS = 5;
const MIN_CANDIDATES_FOR_EMBEDDING = 3;

const STOPWORDS = new Set([
  'the', 'this', 'that', 'with', 'from', 'have', 'about', 'your', 'into',
  'there', 'their', 'were', 'which', 'would', 'could', 'should', 'been',
  'being', 'does', 'done', 'each', 'every', 'just', 'like', 'make', 'many',
  'more', 'most', 'much', 'must', 'need', 'only', 'other', 'over', 'same',
  'some', 'such', 'than', 'them', 'then', 'these', 'they', 'those', 'through',
  'under', 'very', 'well', 'what', 'when', 'where', 'while', 'will', 'also',
  'back', 'because', 'before', 'between', 'both', 'come', 'even', 'first',
  'give', 'going', 'good', 'great', 'here', 'high', 'know', 'long', 'look',
  'made', 'might', 'move', 'next', 'part', 'people', 'place', 'point',
  'right', 'show', 'small', 'still', 'take', 'tell', 'think', 'time',
  'turn', 'used', 'want', 'ways', 'work', 'year', 'keep', 'help',
  'said', 'after', 'again', 'came', 'call', 'down', 'find', 'found',
  'hand', 'home', 'last', 'left', 'life', 'line', 'list', 'name',
  'number', 'order', 'page', 'read', 'self', 'side', 'since', 'state',
  'using', 'upon', 'went', 'word',
]);

export function createPageTopicExtractor(
  deps: PageTopicExtractorDeps,
): PageTopicExtractor {
  function extractCandidates(): string[] {
    let text = deps.getTextContent();
    if (!text || text.length < 10) return [];

    if (text.length > MAX_INPUT_LENGTH) {
      text = text.slice(0, MAX_INPUT_LENGTH);
    }

    const normalized = text.toLowerCase().replace(/[^a-z0-9\s.!?\n]/g, ' ');
    const paragraphs = normalized
      .split(/[.!?\n]+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const tokens = normalized
      .replace(/[.!?\n]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= MIN_TOKEN_LENGTH && !STOPWORDS.has(t));

    const unigramFreq = new Map<string, number>();
    for (const token of tokens) {
      unigramFreq.set(token, (unigramFreq.get(token) ?? 0) + 1);
    }

    const bigramFreq = new Map<string, number>();
    for (let i = 0; i < tokens.length - 1; i++) {
      const bigram = `${tokens[i]} ${tokens[i + 1]}`;
      bigramFreq.set(bigram, (bigramFreq.get(bigram) ?? 0) + 1);
    }

    const paragraphPresence = new Map<string, number>();
    for (const para of paragraphs) {
      const paraTokens = new Set(
        para.split(/\s+/).filter((t) => t.length >= MIN_TOKEN_LENGTH && !STOPWORDS.has(t)),
      );
      for (const token of paraTokens) {
        paragraphPresence.set(token, (paragraphPresence.get(token) ?? 0) + 1);
      }
    }

    const consensusBoost = (term: string): number => {
      const words = term.split(' ');
      const maxPresence = Math.max(...words.map((w) => paragraphPresence.get(w) ?? 0));
      return maxPresence >= 2 ? 1.5 : 1.0;
    };

    const scored: Array<{ term: string; score: number }> = [];

    for (const [bigram, count] of bigramFreq) {
      if (count >= 2) {
        scored.push({ term: bigram, score: count * 1.5 * consensusBoost(bigram) });
      }
    }

    for (const [token, count] of unigramFreq) {
      const coveredByBigram = scored.some(
        (s) => s.term.includes(token) && s.term.includes(' '),
      );
      if (!coveredByBigram) {
        scored.push({ term: token, score: count * consensusBoost(token) });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, MAX_CANDIDATES).map((s) => s.term);
  }

  return { extractCandidates };
}

export function createEmbeddingPageTopicExtractor(
  deps: EmbeddingPageTopicExtractorDeps,
): EmbeddingPageTopicExtractor {
  const base = createPageTopicExtractor(deps);

  async function clusterCandidates(
    candidates: string[],
    embeddings: number[][],
  ): Promise<Array<{ representative: string; members: string[]; embedding: number[] }>> {
    const clusters: Array<{ representative: string; members: string[]; embedding: number[] }> = [];
    
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i]!;
      const embedding = embeddings[i]!;
      
      let merged = false;
      for (const cluster of clusters) {
        const sim = denseCosineSimilarity(embedding, cluster.embedding);
        if (sim > CLUSTER_THRESHOLD) {
          cluster.members.push(candidate);
          merged = true;
          break;
        }
      }
      
      if (!merged) {
        clusters.push({ representative: candidate, members: [candidate], embedding });
      }
    }
    
    clusters.sort((a, b) => b.members.length - a.members.length);
    return clusters.slice(0, MAX_TOPICS);
  }

  async function extractTopics(): Promise<string[]> {
    const candidates = base.extractCandidates();
    if (candidates.length === 0) return [];
    if (candidates.length < MIN_CANDIDATES_FOR_EMBEDDING) return candidates;

    try {
      const embeddings = await deps.embed(candidates);
      const clusters = await clusterCandidates(candidates, embeddings);
      return clusters.map((c) => c.representative);
    } catch {
      return [];
    }
  }

  async function extractTopicClusters(): Promise<Array<{ label: string; embedding: number[] }>> {
    const candidates = base.extractCandidates();
    if (candidates.length === 0) return [];
    
    try {
      const embeddings = await deps.embed(candidates);
      
      if (candidates.length < MIN_CANDIDATES_FOR_EMBEDDING) {
        return candidates.map((candidate, i) => ({
          label: candidate,
          embedding: embeddings[i]!,
        }));
      }

      const clusters = await clusterCandidates(candidates, embeddings);
      return clusters.map((c) => ({
        label: c.representative,
        embedding: c.embedding,
      }));
    } catch {
      return [];
    }
  }

  return { extractCandidates: base.extractCandidates, extractTopics, extractTopicClusters };
}
