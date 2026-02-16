import { describe, it, expect, beforeEach, mock } from 'bun:test';
import type { TopicPreferenceRecord } from '../memory/stores.ts';
import {
  createTopicPreferenceStore,
  denseCosineSimilarity,
  type TopicPreferenceStoreDeps,
  type TopicPreferenceStore,
} from './topic-preference-store.ts';

function makeVector(values: number[]): number[] {
  const vec = new Array(384).fill(0);
  for (let i = 0; i < values.length; i++) vec[i] = values[i]!;
  return vec;
}

const VECTORS: Record<string, number[]> = {
  'AI model': makeVector([1, 0]),
  'artificial intelligence': makeVector([0.98, 0.199]),
  ML: makeVector([0.9, 0.436]),
  cooking: makeVector([0, 1]),
  baking: makeVector([0.1, 0.995]),
  'deep learning': makeVector([0.95, 0.312]),
};

function createMockDeps(): {
  deps: TopicPreferenceStoreDeps;
  records: TopicPreferenceRecord[];
} {
  const records: TopicPreferenceRecord[] = [];

  const deps: TopicPreferenceStoreDeps = {
    embed: mock(async (texts: string[]) =>
      texts.map((t) => VECTORS[t] ?? makeVector([0.5, 0.5])),
    ),
    loadAll: mock(async () => [...records]),
    save: mock(async (record: TopicPreferenceRecord) => {
      const idx = records.findIndex((r) => r.topic === record.topic);
      if (idx >= 0) records[idx] = record;
      else records.push(record);
    }),
    remove: mock(async (topic: string) => {
      const idx = records.findIndex((r) => r.topic === topic);
      if (idx >= 0) records.splice(idx, 1);
    }),
  };

  return { deps, records };
}

describe('denseCosineSimilarity', () => {
  it('returns 1 for identical unit vectors', () => {
    const v = makeVector([1, 0]);
    expect(denseCosineSimilarity(v, v)).toBeCloseTo(1.0, 5);
  });

  it('returns 0 for orthogonal vectors', () => {
    const a = makeVector([1, 0]);
    const b = makeVector([0, 1]);
    expect(denseCosineSimilarity(a, b)).toBeCloseTo(0.0, 5);
  });

  it('returns high similarity for similar vectors', () => {
    const a = VECTORS['AI model']!;
    const b = VECTORS['artificial intelligence']!;
    const sim = denseCosineSimilarity(a, b);
    expect(sim).toBeGreaterThan(0.95);
  });

  it('returns moderate similarity for somewhat related vectors', () => {
    const a = VECTORS['AI model']!;
    const b = VECTORS['ML']!;
    const sim = denseCosineSimilarity(a, b);
    expect(sim).toBeGreaterThan(0.8);
    expect(sim).toBeLessThan(0.95);
  });
});

describe('TopicPreferenceStore', () => {
  let store: TopicPreferenceStore;
  let deps: TopicPreferenceStoreDeps;
  let records: TopicPreferenceRecord[];

  beforeEach(() => {
    ({ deps, records } = createMockDeps());
    store = createTopicPreferenceStore(deps);
  });

  describe('insert', () => {
    it('creates entry with embedding for new topic', async () => {
      await store.insert('AI model', 1.0);

      expect(records).toHaveLength(1);
      expect(records[0]!.topic).toBe('AI model');
      expect(records[0]!.weight).toBe(1.0);
      expect(records[0]!.embedding).toEqual(VECTORS['AI model']!);
      expect(records[0]!.modelId).toBe('all-MiniLM-L6-v2');
      expect(typeof records[0]!.updatedAt).toBe('number');
    });

     it('merges weight when similarity > 0.95 (dedup)', async () => {
       await store.insert('AI model', 1.0);
       await store.insert('artificial intelligence', 0.5);
 
       expect(records).toHaveLength(1);
       expect(records[0]!.topic).toBe('AI model');
       expect(records[0]!.weight).toBeCloseTo(0.976, 2);
     });

    it('creates new entry when similarity < 0.95', async () => {
      await store.insert('AI model', 1.0);
      await store.insert('cooking', 0.3);

      expect(records).toHaveLength(2);
      expect(records[0]!.topic).toBe('AI model');
      expect(records[1]!.topic).toBe('cooking');
    });

     it('merges into most similar existing topic when multiple exist', async () => {
       await store.insert('AI model', 1.0);
       await store.insert('cooking', 0.3);
       await store.insert('artificial intelligence', 0.5);
 
       expect(records).toHaveLength(2);
       const aiRecord = records.find((r) => r.topic === 'AI model')!;
       expect(aiRecord.weight).toBeCloseTo(0.976, 2);
     });
  });

   describe('adjustWeight', () => {
     it('modifies existing weight by delta', async () => {
       await store.insert('AI model', 1.0);
       await store.adjustWeight('AI model', -0.5);
 
       expect(records[0]!.weight).toBeCloseTo(0.805, 2);
     });
 
     it('inserts if topic not found', async () => {
       await store.adjustWeight('new topic', 0.3);
 
       expect(records).toHaveLength(1);
       expect(records[0]!.topic).toBe('new topic');
       expect(records[0]!.weight).toBeCloseTo(0.3, 5);
     });
 
     it('accumulates multiple adjustments', async () => {
       await store.insert('AI model', 1.0);
       await store.adjustWeight('AI model', -0.3);
       await store.adjustWeight('AI model', 0.1);
 
       expect(records[0]!.weight).toBeCloseTo(0.7959, 2);
     });
   });

  describe('score', () => {
    it('returns stored weight for exact match', async () => {
      await store.insert('AI model', 1.0);

      const result = await store.score(['AI model']);
      expect(result).toBeCloseTo(1.0, 5);
    });

    it('returns weighted mean of top-3 for unknown topic', async () => {
      await store.insert('AI model', 1.0);
      await store.insert('cooking', -0.5);

      const result = await store.score(['ML']);
      // ML is similar to AI model (sim ~0.9) and dissimilar to cooking (sim ~0.436)
      // weighted mean = (0.9 * 1.0 + 0.436 * -0.5) / 2
      expect(typeof result).toBe('number');
      expect(result).not.toBe(0);
    });

    it('returns 0 for empty store', async () => {
      const result = await store.score(['anything']);
      expect(result).toBe(0);
    });

    it('returns 0 for empty topics array', async () => {
      await store.insert('AI model', 1.0);

      const result = await store.score([]);
      expect(result).toBe(0);
    });

    it('sums scores for multiple topics', async () => {
      await store.insert('AI model', 1.0);
      await store.insert('cooking', 0.5);

      const individual1 = await store.score(['AI model']);
      const individual2 = await store.score(['cooking']);
      const combined = await store.score(['AI model', 'cooking']);

      expect(combined).toBeCloseTo(individual1 + individual2, 5);
    });

    it('uses top-3 most similar for weighted mean', async () => {
      await store.insert('AI model', 1.0);
      await store.insert('cooking', -0.5);
      await store.insert('deep learning', 0.8);

      const result = await store.score(['ML']);
      expect(typeof result).toBe('number');
    });
  });

  describe('getPreferenceProfile', () => {
    it('returns all topics with weights', async () => {
      await store.insert('AI model', 1.0);
      await store.insert('cooking', -0.5);

      const profile = await store.getPreferenceProfile();

      expect(profile).toEqual({
        'AI model': 1.0,
        cooking: -0.5,
      });
    });

    it('returns empty object for empty store', async () => {
      const profile = await store.getPreferenceProfile();
      expect(profile).toEqual({});
    });
  });

   describe('invalidateOnModelChange', () => {
     it('removes records with mismatched modelId', async () => {
       await store.insert('AI model', 1.0);
       await store.insert('cooking', 0.5);
 
       await store.invalidateOnModelChange('new-model-v2');
 
       expect(records).toHaveLength(0);
       expect(deps.remove).toHaveBeenCalledTimes(2);
     });
 
     it('preserves records with matching modelId', async () => {
       await store.insert('AI model', 1.0);
 
       await store.invalidateOnModelChange('all-MiniLM-L6-v2');
 
       expect(records).toHaveLength(1);
     });
 
     it('only removes mismatched records in mixed set', async () => {
       await store.insert('AI model', 1.0);
       records[0]!.modelId = 'old-model';
       await store.insert('cooking', 0.5);
 
       await store.invalidateOnModelChange('all-MiniLM-L6-v2');
 
       expect(records).toHaveLength(1);
       expect(records[0]!.topic).toBe('cooking');
     });
   });

   describe('EMA scoring behavior', () => {
     it('weight converges toward 1.0 after many positive signals', async () => {
       await store.insert('topic1', 0);
       for (let i = 0; i < 50; i++) await store.adjustWeight('topic1', 1.0);
       expect(records[0]!.weight).toBeGreaterThan(0.9);
       expect(records[0]!.weight).toBeLessThanOrEqual(1.0);
     });

     it('weight converges toward -1.0 after many negative signals', async () => {
       await store.insert('topic1', 0);
       for (let i = 0; i < 50; i++) await store.adjustWeight('topic1', -1.0);
       expect(records[0]!.weight).toBeLessThan(-0.9);
       expect(records[0]!.weight).toBeGreaterThanOrEqual(-1.0);
     });

     it('positive-to-negative shift detected fast (opposing uses ALPHA_CHANGE)', async () => {
       await store.insert('topic1', 0);
       // Build positive weight
       for (let i = 0; i < 10; i++) await store.adjustWeight('topic1', 1.0);
       const positiveWeight = records[0]!.weight;
       expect(positiveWeight).toBeGreaterThan(0.3);
       
       // Now send opposing negative signals
       for (let i = 0; i < 8; i++) await store.adjustWeight('topic1', -1.0);
       expect(records[0]!.weight).toBeLessThan(0); // Should cross zero within 8 opposing signals
     });

     it('negative-to-positive shift detected fast (opposing uses ALPHA_CHANGE)', async () => {
       await store.insert('topic1', 0);
       // Build negative weight
       for (let i = 0; i < 10; i++) await store.adjustWeight('topic1', -1.0);
       const negativeWeight = records[0]!.weight;
       expect(negativeWeight).toBeLessThan(-0.3);
       
       // Now send opposing positive signals — should cross zero within ~5 opposing signals
       for (let i = 0; i < 5; i++) await store.adjustWeight('topic1', 1.0);
       expect(records[0]!.weight).toBeGreaterThan(0);
     });

     it('reinforcement is smooth (same-direction uses ALPHA_REINFORCE)', async () => {
       await store.insert('topic1', 0.5); // start positive
       const initial = records[0]!.weight;
       await store.adjustWeight('topic1', 1.0); // positive reinforcing positive
       const afterOne = records[0]!.weight;
       // Change should be small since ALPHA_REINFORCE = 0.048
       expect(Math.abs(afterOne - initial)).toBeLessThan(0.1);
     });

     it('weight is bounded and does not grow unbounded', async () => {
       await store.insert('topic1', 0);
       for (let i = 0; i < 100; i++) await store.adjustWeight('topic1', 1.0);
       const at100 = records[0]!.weight;
       expect(at100).toBeLessThanOrEqual(1.05);
       expect(at100).toBeGreaterThan(0.95);
     });
   });
});
