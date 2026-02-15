import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { createLocalEmbedder, type EmbeddingPipeline, type EmbedderDeps, type LocalEmbedder } from './local-embedder.ts';

function hashToVector(text: string, dims: number = 384): number[] {
  const vector = new Array<number>(dims);
  let seed = 0;
  for (let i = 0; i < text.length; i++) {
    seed = (seed * 31 + text.charCodeAt(i)) | 0;
  }
  for (let i = 0; i < dims; i++) {
    seed = (seed * 1103515245 + 12345) | 0;
    vector[i] = ((seed >> 16) & 0x7fff) / 0x7fff;
  }
  return vector;
}

function createMockPipeline(): { pipeline: EmbeddingPipeline; callCount: () => number } {
  let calls = 0;
  const pipeline: EmbeddingPipeline = async (
    texts: string[],
    _options?: { pooling: string; normalize: boolean },
  ) => {
    calls++;
    const vectors = texts.map((t) => hashToVector(t));
    return { tolist: () => vectors };
  };
  return { pipeline, callCount: () => calls };
}

function magnitude(v: number[]): number {
  return Math.sqrt(v.reduce((sum, x) => sum + x * x, 0));
}

function cosineSimilarity(a: number[], b: number[]): number {
  const dot = a.reduce((sum, val, i) => sum + val * (b[i] ?? 0), 0);
  return dot / (magnitude(a) * magnitude(b));
}

describe('createLocalEmbedder', () => {
  let mockPipeline: ReturnType<typeof createMockPipeline>;
  let loadModel: EmbedderDeps['loadModel'];
  let embedder: LocalEmbedder;

  beforeEach(() => {
    mockPipeline = createMockPipeline();
    loadModel = mock(async () => mockPipeline.pipeline);
    embedder = createLocalEmbedder({ loadModel });
  });

  it('embed([\'hello\']) returns array with one 384-dim vector', async () => {
    const result = await embedder.embed(['hello']);
    expect(result).toHaveLength(1);
    expect(result[0]).toHaveLength(384);
  });

  it('embed([\'a\', \'b\']) returns 2 vectors', async () => {
    const result = await embedder.embed(['a', 'b']);
    expect(result).toHaveLength(2);
    expect(result[0]).toHaveLength(384);
    expect(result[1]).toHaveLength(384);
  });

  it('vectors are L2-normalized (magnitude ≈ 1.0, tolerance 0.01)', async () => {
    const result = await embedder.embed(['test normalization', 'another string', 'third one']);
    for (const vector of result) {
      const mag = magnitude(vector);
      expect(Math.abs(mag - 1.0)).toBeLessThan(0.01);
    }
  });

  it('isReady() returns false before init, true after', async () => {
    expect(embedder.isReady()).toBe(false);
    await embedder.initialize();
    expect(embedder.isReady()).toBe(true);
  });

  it('similar texts produce high cosine similarity', async () => {
    const [vecA, vecB] = await embedder.embed(['the quick brown fox', 'the quick brown dog']);
    expect(vecA).toBeDefined();
    expect(vecB).toBeDefined();
    const similarity = cosineSimilarity(vecA!, vecB!);
    expect(similarity).toBeGreaterThan(0.5);
  });

  it('dissimilar texts produce low cosine similarity', async () => {
    const [vecA, vecB] = await embedder.embed(['hello world', 'zzzzz99999xxxxxx']);
    expect(vecA).toBeDefined();
    expect(vecB).toBeDefined();
    const similarity = cosineSimilarity(vecA!, vecB!);
    expect(similarity).toBeLessThan(0.95);
  });

  it('lazy loading: model not loaded at import, loaded on first initialize()', async () => {
    expect(loadModel).toHaveBeenCalledTimes(0);
    expect(embedder.isReady()).toBe(false);

    await embedder.initialize();

    expect(loadModel).toHaveBeenCalledTimes(1);
    expect(embedder.isReady()).toBe(true);
  });

  it('pipeline cached after first load: second initialize() does not re-load', async () => {
    await embedder.initialize();
    expect(loadModel).toHaveBeenCalledTimes(1);

    await embedder.initialize();
    expect(loadModel).toHaveBeenCalledTimes(1);
  });

  it('embed() auto-initializes if not ready', async () => {
    expect(embedder.isReady()).toBe(false);
    await embedder.embed(['auto init']);
    expect(embedder.isReady()).toBe(true);
    expect(loadModel).toHaveBeenCalledTimes(1);
  });

  it('batch embedding processes all texts through pipeline once', async () => {
    const texts = ['alpha', 'beta', 'gamma', 'delta'];
    const result = await embedder.embed(texts);
    expect(result).toHaveLength(4);
    expect(mockPipeline.callCount()).toBe(1);
  });
});
