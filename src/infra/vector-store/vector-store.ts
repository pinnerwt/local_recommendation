export interface VectorEntry {
  id: string;
  embedding: number[];
  metadata: {
    label: string;
    weight: number;
    domain: string;
    lastSeen: number;
    modelId: string;
  };
}

export interface SearchResult {
  entry: VectorEntry;
  similarity: number;
}

export interface VectorStoreDeps {
  loadAll: () => Promise<VectorEntry[]>;
  save: (entry: VectorEntry) => Promise<void>;
  remove: (id: string) => Promise<void>;
  clearAll: () => Promise<void>;
}

export interface VectorStore {
  insert(
    label: string,
    weight: number,
    embedding: number[],
    metadata?: Partial<VectorEntry['metadata']>,
  ): Promise<void>;
  adjustWeight(embedding: number[], delta: number): Promise<void>;
  search(queryEmbedding: number[], topK?: number): Promise<SearchResult[]>;
  score(queryEmbedding: number[], topK?: number): Promise<number>;
  getAll(): Promise<VectorEntry[]>;
  remove(id: string): Promise<void>;
  clear(): Promise<void>;
  invalidateOnModelChange(currentModelId: string): Promise<void>;
}

const MODEL_ID = 'all-MiniLM-L6-v2';
const DEDUP_THRESHOLD = 0.95;
const TOP_K = 3;
const ALPHA_CHANGE = 0.13;
const ALPHA_REINFORCE = 0.048;

export function denseCosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  return dot;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function applyEma(
  existingWeight: number,
  incomingWeight: number,
): number {
  const isOpposing =
    (incomingWeight > 0 && existingWeight < 0) ||
    (incomingWeight < 0 && existingWeight > 0);
  const alpha = isOpposing ? ALPHA_CHANGE : ALPHA_REINFORCE;
  return alpha * incomingWeight + (1 - alpha) * existingWeight;
}

export function createVectorStore(deps: VectorStoreDeps): VectorStore {
  async function insert(
    label: string,
    weight: number,
    embedding: number[],
    extraMetadata?: Partial<VectorEntry['metadata']>,
  ): Promise<void> {
    const all = await deps.loadAll();

    let bestSim = -Infinity;
    let bestEntry: VectorEntry | null = null;

    for (const entry of all) {
      if (entry.embedding.length === 0) continue;
      const sim = denseCosineSimilarity(embedding, entry.embedding);
      if (sim > bestSim) {
        bestSim = sim;
        bestEntry = entry;
      }
    }

    if (bestEntry && bestSim > DEDUP_THRESHOLD) {
      const mergedWeight = applyEma(bestEntry.metadata.weight, weight);
      await deps.save({
        ...bestEntry,
        metadata: {
          ...bestEntry.metadata,
          weight: mergedWeight,
          lastSeen: Date.now(),
          ...extraMetadata,
        },
      });
    } else {
      await deps.save({
        id: generateId(),
        embedding,
        metadata: {
          label,
          weight,
          domain: '',
          lastSeen: Date.now(),
          modelId: MODEL_ID,
          ...extraMetadata,
        },
      });
    }
  }

  async function adjustWeight(
    embedding: number[],
    delta: number,
  ): Promise<void> {
    const all = await deps.loadAll();

    let bestSim = -Infinity;
    let bestEntry: VectorEntry | null = null;

    for (const entry of all) {
      if (entry.embedding.length === 0) continue;
      const sim = denseCosineSimilarity(embedding, entry.embedding);
      if (sim > bestSim) {
        bestSim = sim;
        bestEntry = entry;
      }
    }

    if (bestEntry && bestSim > DEDUP_THRESHOLD) {
      const newWeight = applyEma(bestEntry.metadata.weight, delta);
      await deps.save({
        ...bestEntry,
        metadata: {
          ...bestEntry.metadata,
          weight: newWeight,
          lastSeen: Date.now(),
        },
      });
    }
  }

  async function search(
    queryEmbedding: number[],
    topK: number = TOP_K,
  ): Promise<SearchResult[]> {
    const all = await deps.loadAll();
    const similarities: SearchResult[] = [];

    for (const entry of all) {
      if (entry.embedding.length === 0) continue;
      const similarity = denseCosineSimilarity(queryEmbedding, entry.embedding);
      similarities.push({ entry, similarity });
    }

    similarities.sort((a, b) => b.similarity - a.similarity);
    return similarities.slice(0, topK);
  }

  async function score(
    queryEmbedding: number[],
    topK: number = TOP_K,
  ): Promise<number> {
    const results = await search(queryEmbedding, topK);
    if (results.length === 0) return 0;

    let weightedSum = 0;
    for (const result of results) {
      weightedSum += result.similarity * result.entry.metadata.weight;
    }
    return weightedSum / results.length;
  }

  async function getAll(): Promise<VectorEntry[]> {
    return deps.loadAll();
  }

  async function remove(id: string): Promise<void> {
    await deps.remove(id);
  }

  async function clear(): Promise<void> {
    await deps.clearAll();
  }

  async function invalidateOnModelChange(
    currentModelId: string,
  ): Promise<void> {
    const all = await deps.loadAll();
    for (const entry of all) {
      if (entry.metadata.modelId !== currentModelId) {
        await deps.remove(entry.id);
      }
    }
  }

  return {
    insert,
    adjustWeight,
    search,
    score,
    getAll,
    remove,
    clear,
    invalidateOnModelChange,
  };
}
