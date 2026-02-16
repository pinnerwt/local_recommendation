import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  createVectorStore,
  denseCosineSimilarity,
  type VectorEntry,
  type VectorStoreDeps,
  type VectorStore,
} from './vector-store.ts';

function makeVector(values: number[]): number[] {
  const vec = new Array(384).fill(0);
  for (let i = 0; i < values.length; i++) vec[i] = values[i]!;
  return vec;
}

function normalize(values: number[]): number[] {
  let norm = 0;
  for (const v of values) norm += v * v;
  norm = Math.sqrt(norm);
  if (norm === 0) return values;
  return values.map((v) => v / norm);
}

const EMBEDDINGS = {
  ai: makeVector(normalize([1, 0])),
  aiSimilar: makeVector(normalize([0.99, 0.1])),
  ml: makeVector(normalize([0.85, 0.52])),
  cooking: makeVector(normalize([0, 1])),
  baking: makeVector(normalize([0.1, 0.995])),
};

function createMockDeps(): {
  deps: VectorStoreDeps;
  entries: VectorEntry[];
} {
  const entries: VectorEntry[] = [];

  const deps: VectorStoreDeps = {
    loadAll: mock(async () => [...entries]),
    save: mock(async (entry: VectorEntry) => {
      const idx = entries.findIndex((e) => e.id === entry.id);
      if (idx >= 0) entries[idx] = entry;
      else entries.push(entry);
    }),
    remove: mock(async (id: string) => {
      const idx = entries.findIndex((e) => e.id === id);
      if (idx >= 0) entries.splice(idx, 1);
    }),
    clearAll: mock(async () => {
      entries.length = 0;
    }),
  };

  return { deps, entries };
}

describe('denseCosineSimilarity', () => {
  it('returns 1 for identical unit vectors', () => {
    const v = makeVector(normalize([1, 0]));
    expect(denseCosineSimilarity(v, v)).toBeCloseTo(1.0, 5);
  });

  it('returns 0 for orthogonal vectors', () => {
    const a = makeVector(normalize([1, 0]));
    const b = makeVector(normalize([0, 1]));
    expect(denseCosineSimilarity(a, b)).toBeCloseTo(0.0, 5);
  });

  it('returns high similarity for similar vectors', () => {
    const sim = denseCosineSimilarity(EMBEDDINGS.ai, EMBEDDINGS.aiSimilar);
    expect(sim).toBeGreaterThan(0.95);
  });

  it('returns moderate similarity for related vectors', () => {
    const sim = denseCosineSimilarity(EMBEDDINGS.ai, EMBEDDINGS.ml);
    expect(sim).toBeGreaterThan(0.7);
    expect(sim).toBeLessThan(0.95);
  });
});

describe('VectorStore', () => {
  let store: VectorStore;
  let deps: VectorStoreDeps;
  let entries: VectorEntry[];

  beforeEach(() => {
    ({ deps, entries } = createMockDeps());
    store = createVectorStore(deps);
  });

  describe('insert', () => {
    it('creates entry for new topic', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);

      expect(entries).toHaveLength(1);
      expect(entries[0]!.metadata.label).toBe('AI model');
      expect(entries[0]!.metadata.weight).toBe(1.0);
      expect(entries[0]!.embedding).toEqual(EMBEDDINGS.ai);
      expect(entries[0]!.metadata.modelId).toBe('all-MiniLM-L6-v2');
      expect(typeof entries[0]!.id).toBe('string');
      expect(entries[0]!.id.length).toBeGreaterThan(0);
    });

    it('merges weight when similarity > 0.95 (dedup, reinforcing)', async () => {
      await store.insert('AI model', 0.8, EMBEDDINGS.ai);
      await store.insert('AI similar', 0.6, EMBEDDINGS.aiSimilar);

      expect(entries).toHaveLength(1);
      expect(entries[0]!.metadata.label).toBe('AI model');
      const expected = 0.048 * 0.6 + (1 - 0.048) * 0.8;
      expect(entries[0]!.metadata.weight).toBeCloseTo(expected, 3);
    });

    it('merges weight with ALPHA_CHANGE for opposing insert', async () => {
      await store.insert('AI model', 0.8, EMBEDDINGS.ai);
      await store.insert('AI similar', -0.5, EMBEDDINGS.aiSimilar);

      expect(entries).toHaveLength(1);
      const expected = 0.13 * -0.5 + (1 - 0.13) * 0.8;
      expect(entries[0]!.metadata.weight).toBeCloseTo(expected, 3);
    });

    it('creates new entry when similarity < 0.95', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', 0.3, EMBEDDINGS.cooking);

      expect(entries).toHaveLength(2);
      expect(entries[0]!.metadata.label).toBe('AI model');
      expect(entries[1]!.metadata.label).toBe('cooking');
    });

    it('applies optional metadata overrides', async () => {
      await store.insert('react hooks', 0.5, EMBEDDINGS.ai, {
        domain: 'reactjs.org',
      });

      expect(entries[0]!.metadata.domain).toBe('reactjs.org');
    });
  });

  describe('adjustWeight', () => {
    it('applies opposing EMA with ALPHA_CHANGE', async () => {
      await store.insert('AI model', 0.8, EMBEDDINGS.ai);
      await store.adjustWeight(EMBEDDINGS.ai, -0.5);

      const expected = 0.13 * -0.5 + (1 - 0.13) * 0.8;
      expect(entries[0]!.metadata.weight).toBeCloseTo(expected, 3);
    });

    it('applies reinforcing EMA with ALPHA_REINFORCE', async () => {
      await store.insert('AI model', 0.5, EMBEDDINGS.ai);
      await store.adjustWeight(EMBEDDINGS.ai, 0.3);

      const expected = 0.048 * 0.3 + (1 - 0.048) * 0.5;
      expect(entries[0]!.metadata.weight).toBeCloseTo(expected, 3);
    });

    it('does nothing when no matching entry found', async () => {
      await store.insert('cooking', 0.5, EMBEDDINGS.cooking);
      await store.adjustWeight(EMBEDDINGS.ai, 0.5);

      expect(entries).toHaveLength(1);
      expect(entries[0]!.metadata.weight).toBe(0.5);
    });

    it('accumulates multiple adjustments', async () => {
      await store.insert('AI model', 0.8, EMBEDDINGS.ai);
      await store.adjustWeight(EMBEDDINGS.ai, -0.3);
      await store.adjustWeight(EMBEDDINGS.ai, 0.1);

      expect(typeof entries[0]!.metadata.weight).toBe('number');
      expect(entries[0]!.metadata.weight).not.toBe(0.8);
    });
  });

  describe('search', () => {
    it('returns entries sorted by similarity descending', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', 0.5, EMBEDDINGS.cooking);
      await store.insert('ML', 0.7, EMBEDDINGS.ml);

      const results = await store.search(EMBEDDINGS.ai, 3);

      expect(results).toHaveLength(3);
      expect(results[0]!.similarity).toBeGreaterThanOrEqual(
        results[1]!.similarity,
      );
      expect(results[1]!.similarity).toBeGreaterThanOrEqual(
        results[2]!.similarity,
      );
      expect(results[0]!.entry.metadata.label).toBe('AI model');
    });

    it('returns empty array for empty store', async () => {
      const results = await store.search(EMBEDDINGS.ai);
      expect(results).toEqual([]);
    });

    it('returns fewer entries when store has less than topK', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);

      const results = await store.search(EMBEDDINGS.ai, 5);
      expect(results).toHaveLength(1);
    });

    it('respects custom topK', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', 0.5, EMBEDDINGS.cooking);
      await store.insert('ML', 0.7, EMBEDDINGS.ml);

      const results = await store.search(EMBEDDINGS.ai, 2);
      expect(results).toHaveLength(2);
    });
  });

  describe('score', () => {
    it('returns weighted mean of top-K matches', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', -0.5, EMBEDDINGS.cooking);
      await store.insert('ML', 0.7, EMBEDDINGS.ml);

      const result = await store.score(EMBEDDINGS.ai, 3);

      expect(typeof result).toBe('number');
      expect(result).not.toBe(0);
    });

    it('returns 0 on cold start (empty store)', async () => {
      const result = await store.score(EMBEDDINGS.ai);
      expect(result).toBe(0);
    });

    it('score is in range [-1, 1]', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', -1.0, EMBEDDINGS.cooking);

      const result = await store.score(EMBEDDINGS.ml);
      expect(result).toBeGreaterThanOrEqual(-1);
      expect(result).toBeLessThanOrEqual(1);
    });

    it('uses default topK of 3', async () => {
      await store.insert('entry1', 0.5, EMBEDDINGS.ai);
      await store.insert('entry2', 0.3, EMBEDDINGS.cooking);

      const result = await store.score(EMBEDDINGS.ai);
      expect(typeof result).toBe('number');
    });
  });

  describe('remove', () => {
    it('deletes entry by id', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      const id = entries[0]!.id;

      await store.remove(id);
      expect(entries).toHaveLength(0);
    });
  });

  describe('clear', () => {
    it('removes all entries', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', 0.5, EMBEDDINGS.cooking);

      await store.clear();

      const all = await store.getAll();
      expect(all).toHaveLength(0);
    });
  });

  describe('invalidateOnModelChange', () => {
    it('removes entries with mismatched modelId', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', 0.5, EMBEDDINGS.cooking);

      await store.invalidateOnModelChange('new-model-v2');

      expect(entries).toHaveLength(0);
    });

    it('preserves entries with matching modelId', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);

      await store.invalidateOnModelChange('all-MiniLM-L6-v2');

      expect(entries).toHaveLength(1);
    });

    it('only removes mismatched entries in mixed set', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      entries[0]!.metadata.modelId = 'old-model';
      await store.insert('cooking', 0.5, EMBEDDINGS.cooking);

      await store.invalidateOnModelChange('all-MiniLM-L6-v2');

      expect(entries).toHaveLength(1);
      expect(entries[0]!.metadata.label).toBe('cooking');
    });
  });

  describe('EMA behavior', () => {
    it('weight converges toward 1.0 after many positive signals', async () => {
      await store.insert('topic', 0, EMBEDDINGS.ai);
      for (let i = 0; i < 50; i++) await store.adjustWeight(EMBEDDINGS.ai, 1.0);

      expect(entries[0]!.metadata.weight).toBeGreaterThan(0.9);
      expect(entries[0]!.metadata.weight).toBeLessThanOrEqual(1.0);
    });

    it('positive-to-negative shift detected fast', async () => {
      await store.insert('topic', 0, EMBEDDINGS.ai);
      for (let i = 0; i < 10; i++) await store.adjustWeight(EMBEDDINGS.ai, 1.0);
      expect(entries[0]!.metadata.weight).toBeGreaterThan(0.3);

      for (let i = 0; i < 8; i++)
        await store.adjustWeight(EMBEDDINGS.ai, -1.0);
      expect(entries[0]!.metadata.weight).toBeLessThan(0);
    });

    it('reinforcement is smooth', async () => {
      await store.insert('topic', 0.5, EMBEDDINGS.ai);
      const initial = entries[0]!.metadata.weight;
      await store.adjustWeight(EMBEDDINGS.ai, 1.0);
      const afterOne = entries[0]!.metadata.weight;
      expect(Math.abs(afterOne - initial)).toBeLessThan(0.1);
    });

    it('weight is bounded', async () => {
      await store.insert('topic', 0, EMBEDDINGS.ai);
      for (let i = 0; i < 100; i++)
        await store.adjustWeight(EMBEDDINGS.ai, 1.0);
      expect(entries[0]!.metadata.weight).toBeLessThanOrEqual(1.05);
      expect(entries[0]!.metadata.weight).toBeGreaterThan(0.95);
    });
  });

  describe('getAll', () => {
    it('returns all stored entries', async () => {
      await store.insert('AI model', 1.0, EMBEDDINGS.ai);
      await store.insert('cooking', 0.5, EMBEDDINGS.cooking);

      const all = await store.getAll();
      expect(all).toHaveLength(2);
    });

    it('returns empty array for empty store', async () => {
      const all = await store.getAll();
      expect(all).toEqual([]);
    });
  });
});
