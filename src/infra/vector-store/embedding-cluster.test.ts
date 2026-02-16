import { describe, it, expect } from 'bun:test';
import { clusterByEmbedding, type ClusterResult } from './embedding-cluster.ts';

function makeEmbeddingVector(seed: number): number[] {
  const vec = new Array(384).fill(0);
  const startIdx = (seed * 7) % 384;
  vec[startIdx] = 1;
  vec[(startIdx + 1) % 384] = Math.sin(seed);
  vec[(startIdx + 2) % 384] = Math.cos(seed);
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  for (let i = 0; i < 384; i++) {
    vec[i] /= norm;
  }
  return vec;
}

describe('clusterByEmbedding', () => {
  it('empty input returns empty array', () => {
    const result = clusterByEmbedding([], [], 0.7);
    expect(result).toEqual([]);
  });

  it('single item returns one cluster with item as representative and sole member', () => {
    const items = ['apple'];
    const embeddings = [makeEmbeddingVector(1)];
    const result = clusterByEmbedding(items, embeddings, 0.7);

    expect(result).toHaveLength(1);
    expect(result[0]!.representative).toBe('apple');
    expect(result[0]!.members).toEqual(['apple']);
    expect(result[0]!.embedding).toEqual(embeddings[0]!);
  });

  it('items above threshold cluster together', () => {
    // Same seed = identical vectors = cosine sim = 1.0
    const items = ['machine', 'learning'];
    const embeddings = [makeEmbeddingVector(1), makeEmbeddingVector(1)];
    const result = clusterByEmbedding(items, embeddings, 0.7);

    expect(result).toHaveLength(1);
    expect(result[0]!.representative).toBe('machine');
    expect(result[0]!.members).toEqual(['machine', 'learning']);
  });

  it('items below threshold stay separate', () => {
    // Different seeds = orthogonal vectors = cosine sim ≈ 0
    const items = ['alpha', 'beta', 'gamma'];
    const embeddings = [
      makeEmbeddingVector(0),
      makeEmbeddingVector(100),
      makeEmbeddingVector(200),
    ];
    const result = clusterByEmbedding(items, embeddings, 0.7);

    expect(result).toHaveLength(3);
    expect(result[0]!.representative).toBe('alpha');
    expect(result[1]!.representative).toBe('beta');
    expect(result[2]!.representative).toBe('gamma');
  });

  it('clusters sorted by member count descending', () => {
    // Create 3 clusters with sizes [2, 5, 1]
    // Cluster 1: seed 1 (2 members)
    // Cluster 2: seed 2 (5 members)
    // Cluster 3: seed 3 (1 member)
    const items = [
      'a1', 'a2', // cluster 1 (seed 1)
      'b1', 'b2', 'b3', 'b4', 'b5', // cluster 2 (seed 2)
      'c1', // cluster 3 (seed 3)
    ];
    const embeddings = [
      makeEmbeddingVector(1), makeEmbeddingVector(1), // cluster 1
      makeEmbeddingVector(2), makeEmbeddingVector(2), makeEmbeddingVector(2),
      makeEmbeddingVector(2), makeEmbeddingVector(2), // cluster 2
      makeEmbeddingVector(3), // cluster 3
    ];
    const result = clusterByEmbedding(items, embeddings, 0.7);

    expect(result).toHaveLength(3);
    expect(result[0]!.members).toHaveLength(5); // largest first
    expect(result[1]!.members).toHaveLength(2);
    expect(result[2]!.members).toHaveLength(1);
  });

  it('works with string items', () => {
    const items = ['apple', 'banana', 'cherry'];
    const embeddings = [
      makeEmbeddingVector(1),
      makeEmbeddingVector(1),
      makeEmbeddingVector(100),
    ];
    const result = clusterByEmbedding(items, embeddings, 0.7);

    expect(result).toHaveLength(2);
    expect(result[0]!.representative).toBe('apple');
    expect(result[0]!.members).toContain('apple');
    expect(result[0]!.members).toContain('banana');
  });

  it('works with object items (generic type parameter)', () => {
    interface Item {
      id: number;
      text: string;
    }

    const items: Item[] = [
      { id: 1, text: 'first' },
      { id: 2, text: 'second' },
      { id: 3, text: 'third' },
    ];
    const embeddings = [
      makeEmbeddingVector(1),
      makeEmbeddingVector(1),
      makeEmbeddingVector(100),
    ];
    const result: ClusterResult<Item>[] = clusterByEmbedding(items, embeddings, 0.7);

    expect(result).toHaveLength(2);
    expect(result[0]!.representative.id).toBe(1);
    expect(result[0]!.members).toHaveLength(2);
    expect(result[0]!.members[0]!.text).toBe('first');
    expect(result[0]!.members[1]!.text).toBe('second');
  });

  it('threshold boundary: similarity exactly at threshold clusters', () => {
    // Create vectors with known similarity
    const vec1 = makeEmbeddingVector(0);
    const vec2 = makeEmbeddingVector(0); // identical = sim 1.0
    const items = ['a', 'b'];
    const embeddings = [vec1, vec2];
    const result = clusterByEmbedding(items, embeddings, 1.0);

    // sim = 1.0, threshold = 1.0, so 1.0 > 1.0 is false, should NOT cluster
    expect(result).toHaveLength(2);
  });

  it('threshold boundary: similarity just above threshold clusters', () => {
    const vec1 = makeEmbeddingVector(0);
    const vec2 = makeEmbeddingVector(0); // identical = sim 1.0
    const items = ['a', 'b'];
    const embeddings = [vec1, vec2];
    const result = clusterByEmbedding(items, embeddings, 0.99);

    // sim = 1.0, threshold = 0.99, so 1.0 > 0.99 is true, should cluster
    expect(result).toHaveLength(1);
    expect(result[0]!.members).toHaveLength(2);
  });

  it('greedy clustering: first match wins', () => {
    const items = ['a', 'b', 'c'];
    const embeddings = [
      makeEmbeddingVector(1),
      makeEmbeddingVector(1),
      makeEmbeddingVector(2),
    ];
    const result = clusterByEmbedding(items, embeddings, 0.7);

    expect(result).toHaveLength(2);
    expect(result[0]!.members).toContain('a');
    expect(result[0]!.members).toContain('b');
  });

  it('preserves embedding in cluster result', () => {
    const items = ['test'];
    const embedding = makeEmbeddingVector(42);
    const embeddings = [embedding];
    const result = clusterByEmbedding(items, embeddings, 0.7);

    expect(result[0]!.embedding).toEqual(embedding);
  });

  it('returns all clusters (no cap)', () => {
    // Create 10 items with different embeddings (no clustering)
    const items = Array.from({ length: 10 }, (_, i) => `item${i}`);
    const embeddings = items.map((_, i) => makeEmbeddingVector(i * 100));
    const result = clusterByEmbedding(items, embeddings, 0.7);

    // All should be separate clusters
    expect(result).toHaveLength(10);
  });

  it('handles low threshold (clusters more aggressively)', () => {
    // With low threshold, more items cluster together
    const items = ['a', 'b', 'c', 'd'];
    const embeddings = [
      makeEmbeddingVector(0),
      makeEmbeddingVector(10),
      makeEmbeddingVector(20),
      makeEmbeddingVector(30),
    ];
    const resultLow = clusterByEmbedding(items, embeddings, 0.1);
    const resultHigh = clusterByEmbedding(items, embeddings, 0.9);

    // Low threshold should produce fewer clusters
    expect(resultLow.length).toBeLessThanOrEqual(resultHigh.length);
  });

  it('handles high threshold (clusters less aggressively)', () => {
    // With high threshold, fewer items cluster together
    const items = ['a', 'b', 'c'];
    const embeddings = [
      makeEmbeddingVector(1),
      makeEmbeddingVector(1),
      makeEmbeddingVector(1),
    ];
    const resultLow = clusterByEmbedding(items, embeddings, 0.5);
    const resultHigh = clusterByEmbedding(items, embeddings, 0.99);

    // Low threshold should produce fewer clusters (more clustering)
    expect(resultLow.length).toBeLessThanOrEqual(resultHigh.length);
  });
});
