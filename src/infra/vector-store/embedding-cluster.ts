import { denseCosineSimilarity } from './vector-store.ts';

export interface ClusterResult<T> {
  representative: T;
  members: T[];
  embedding: number[];
}

export function clusterByEmbedding<T>(
  items: T[],
  embeddings: number[][],
  threshold: number,
): ClusterResult<T>[] {
  const clusters: ClusterResult<T>[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const embedding = embeddings[i]!;

    let merged = false;
    for (const cluster of clusters) {
      const sim = denseCosineSimilarity(embedding, cluster.embedding);
      if (sim > threshold) {
        cluster.members.push(item);
        merged = true;
        break;
      }
    }

    if (!merged) {
      clusters.push({ representative: item, members: [item], embedding });
    }
  }

  clusters.sort((a, b) => b.members.length - a.members.length);
  return clusters;
}
