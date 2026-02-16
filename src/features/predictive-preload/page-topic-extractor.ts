import { splitIntoParagraphs } from '../../infra/extraction/paragraph-splitter.ts';
import { clusterByEmbedding } from '../../infra/vector-store/embedding-cluster.ts';

const CLUSTER_THRESHOLD = 0.7;
const MAX_CLUSTERS = 5;

export interface EmbeddingPageTopicExtractorDeps {
  getContentElement: () => HTMLElement | null;
  getStripSelectors: () => string[];
  embed: (texts: string[]) => Promise<number[][]>;
}

export interface EmbeddingPageTopicExtractor {
  extractParagraphs(): string[];
  embedParagraphs(): Promise<Array<{ text: string; embedding: number[] }>>;
  extractParagraphClusters(): Promise<Array<{ label: string; embedding: number[] }>>;
}

export function createEmbeddingPageTopicExtractor(
  deps: EmbeddingPageTopicExtractorDeps,
): EmbeddingPageTopicExtractor {
  function extractParagraphs(): string[] {
    return splitIntoParagraphs({
      getContentElement: deps.getContentElement,
      getStripSelectors: deps.getStripSelectors,
    });
  }

  async function embedParagraphs(): Promise<Array<{ text: string; embedding: number[] }>> {
    const paragraphs = extractParagraphs();
    if (paragraphs.length === 0) return [];

    const embeddings = await deps.embed(paragraphs);
    return paragraphs.map((text, i) => ({
      text,
      embedding: embeddings[i]!,
    }));
  }

  async function extractParagraphClusters(): Promise<Array<{ label: string; embedding: number[] }>> {
    const paragraphs = extractParagraphs();
    if (paragraphs.length === 0) return [];

    try {
      const embeddings = await deps.embed(paragraphs);
      const clusters = clusterByEmbedding(paragraphs, embeddings, CLUSTER_THRESHOLD);
      return clusters.slice(0, MAX_CLUSTERS).map((c) => ({
        label: c.representative,
        embedding: c.embedding,
      }));
    } catch {
      return [];
    }
  }

  return { extractParagraphs, embedParagraphs, extractParagraphClusters };
}
