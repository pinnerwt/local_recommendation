import { describe, it, expect, mock } from 'bun:test';
import {
  createPreferenceBatchProcessor,
  type EngagementEvent,
  type PreferenceBatchDeps,
} from './preference-batch-processor';

function fakeEmbedding(topic: string): number[] {
  const hash = Array.from(topic).reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return Array.from({ length: 4 }, (_, i) => Math.sin(hash + i));
}

describe('PreferenceBatchProcessor', () => {
  function createMockDeps(): {
    deps: PreferenceBatchDeps;
    insertCalls: Array<{ label: string; weight: number; embedding: number[] }>;
    persistedBuffer: EngagementEvent[];
    clearBufferCallCount: { count: number };
    cusumState: { gPlus: number; gMinus: number } | undefined;
  } {
    const insertCalls: Array<{ label: string; weight: number; embedding: number[] }> = [];
    const persistedBuffer: EngagementEvent[] = [];
    const clearBufferCallCount = { count: 0 };
    let cusumState: { gPlus: number; gMinus: number } | undefined = undefined;

    const deps: PreferenceBatchDeps = {
      embedTexts: mock(async (texts: string[]) => texts.map(fakeEmbedding)),
      insertVectorEntry: mock(async (label: string, weight: number, embedding: number[]) => {
        insertCalls.push({ label, weight, embedding });
      }),
      getBufferedEvents: mock(async () => [...persistedBuffer]),
      clearBuffer: mock(async () => {
        clearBufferCallCount.count++;
        persistedBuffer.length = 0;
      }),
      persistBuffer: mock(async (events: EngagementEvent[]) => {
        persistedBuffer.length = 0;
        persistedBuffer.push(...events);
      }),
      getCusumState: mock(async () => cusumState ? { ...cusumState } : undefined),
      persistCusumState: mock(async (state: { gPlus: number; gMinus: number }) => {
        cusumState = { ...state };
      }),
    };

    return { deps, insertCalls, persistedBuffer, clearBufferCallCount, cusumState };
  }

  describe('buffer()', () => {
    it('adds event to internal buffer', async () => {
      const { deps } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech', 'ai'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);

      expect(processor.getBufferedCount()).toBe(1);
    });

    it('persists buffer to storage after adding event', async () => {
      const { deps, persistedBuffer } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);

      expect(deps.persistBuffer).toHaveBeenCalledTimes(1);
      expect(persistedBuffer).toHaveLength(1);
      expect(persistedBuffer[0]).toEqual(event);
    });

    it('accumulates multiple events', async () => {
      const { deps } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event1: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com/1',
        timestamp: Date.now(),
      };

      const event2: EngagementEvent = {
        type: 'negative',
        topics: ['sports'],
        url: 'https://example.com/2',
        timestamp: Date.now(),
      };

      await processor.buffer(event1);
      await processor.buffer(event2);

      expect(processor.getBufferedCount()).toBe(2);
    });
  });

  describe('process()', () => {
    it('embeds topics and calls insertVectorEntry for each topic', async () => {
      const { deps, insertCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech', 'ai', 'ml'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(deps.embedTexts).toHaveBeenCalledWith(['tech', 'ai', 'ml']);
      expect(insertCalls).toHaveLength(3);
      expect(insertCalls[0]!.label).toBe('tech');
      expect(insertCalls[0]!.weight).toBe(1.0);
      expect(insertCalls[0]!.embedding).toEqual(fakeEmbedding('tech'));
      expect(insertCalls[1]!.label).toBe('ai');
      expect(insertCalls[2]!.label).toBe('ml');
    });

    it('processes positive events with +1.0 delta', async () => {
      const { deps, insertCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(insertCalls).toHaveLength(1);
      expect(insertCalls[0]).toMatchObject({ label: 'tech', weight: 1.0 });
    });

    it('processes negative events with -1.0 delta', async () => {
      const { deps, insertCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'negative',
        topics: ['sports'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(insertCalls).toHaveLength(1);
      expect(insertCalls[0]).toMatchObject({ label: 'sports', weight: -1.0 });
    });

    it('processes multiple events in batch', async () => {
      const { deps, insertCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event1: EngagementEvent = {
        type: 'positive',
        topics: ['tech', 'ai'],
        url: 'https://example.com/1',
        timestamp: Date.now(),
      };

      const event2: EngagementEvent = {
        type: 'negative',
        topics: ['sports'],
        url: 'https://example.com/2',
        timestamp: Date.now(),
      };

      await processor.buffer(event1);
      await processor.buffer(event2);
      await processor.process();

      expect(insertCalls).toHaveLength(3);
      expect(insertCalls).toContainEqual(expect.objectContaining({ label: 'tech', weight: 1.0 }));
      expect(insertCalls).toContainEqual(expect.objectContaining({ label: 'ai', weight: 1.0 }));
      expect(insertCalls).toContainEqual(expect.objectContaining({ label: 'sports', weight: -1.0 }));
    });

    it('clears buffer after successful processing', async () => {
      const { deps, clearBufferCallCount } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      expect(processor.getBufferedCount()).toBe(1);

      await processor.process();

      expect(clearBufferCallCount.count).toBe(1);
      expect(processor.getBufferedCount()).toBe(0);
    });

    it('does nothing when buffer is empty', async () => {
      const { deps, insertCalls, clearBufferCallCount } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      await processor.process();

      expect(insertCalls).toHaveLength(0);
      expect(clearBufferCallCount.count).toBe(0);
    });

    it('handles partial failure by keeping remaining events in buffer', async () => {
      const { deps, insertCalls, persistedBuffer } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event1: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com/1',
        timestamp: Date.now(),
      };

      const event2: EngagementEvent = {
        type: 'positive',
        topics: ['ai'],
        url: 'https://example.com/2',
        timestamp: Date.now(),
      };

      const event3: EngagementEvent = {
        type: 'positive',
        topics: ['ml'],
        url: 'https://example.com/3',
        timestamp: Date.now(),
      };

      await processor.buffer(event1);
      await processor.buffer(event2);
      await processor.buffer(event3);

      // Make insertVectorEntry fail on the second event's topic
      let callCount = 0;
      deps.insertVectorEntry = mock(async (label: string, weight: number, embedding: number[]) => {
        insertCalls.push({ label, weight, embedding });
        callCount++;
        if (callCount === 2) {
          throw new Error('Simulated failure');
        }
      });

      await expect(processor.process()).rejects.toThrow('Simulated failure');

      // First event should be processed, remaining events should stay in buffer
      expect(insertCalls).toHaveLength(2);
      expect(processor.getBufferedCount()).toBe(2);
      expect(persistedBuffer).toHaveLength(2);
      expect(persistedBuffer[0]).toEqual(event2);
      expect(persistedBuffer[1]).toEqual(event3);
    });
  });

  describe('getBufferedCount()', () => {
    it('returns 0 for empty buffer', () => {
      const { deps } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      expect(processor.getBufferedCount()).toBe(0);
    });

    it('returns current buffer size', async () => {
      const { deps } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event1: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com/1',
        timestamp: Date.now(),
      };

      const event2: EngagementEvent = {
        type: 'negative',
        topics: ['sports'],
        url: 'https://example.com/2',
        timestamp: Date.now(),
      };

      expect(processor.getBufferedCount()).toBe(0);

      await processor.buffer(event1);
      expect(processor.getBufferedCount()).toBe(1);

      await processor.buffer(event2);
      expect(processor.getBufferedCount()).toBe(2);
    });

    it('returns 0 after processing', async () => {
      const { deps } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      expect(processor.getBufferedCount()).toBe(1);

      await processor.process();
      expect(processor.getBufferedCount()).toBe(0);
    });
  });

  describe('MV3 persistence', () => {
    it('survives simulated worker restart by loading from storage', async () => {
      const { deps, persistedBuffer } = createMockDeps();

      const processor1 = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech', 'ai'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor1.buffer(event);
      expect(persistedBuffer).toHaveLength(1);

      const processor2 = createPreferenceBatchProcessor(deps);

      expect(processor2.getBufferedCount()).toBe(0);

      const insertCalls: Array<{ label: string; weight: number; embedding: number[] }> = [];
      deps.insertVectorEntry = mock(async (label: string, weight: number, embedding: number[]) => {
        insertCalls.push({ label, weight, embedding });
      });

      await processor2.process();

      expect(deps.getBufferedEvents).toHaveBeenCalled();
      expect(deps.embedTexts).toHaveBeenCalledWith(['tech', 'ai']);
      expect(insertCalls).toHaveLength(2);
      expect(insertCalls).toContainEqual(expect.objectContaining({ label: 'tech', weight: 1.0 }));
      expect(insertCalls).toContainEqual(expect.objectContaining({ label: 'ai', weight: 1.0 }));
    });

    it('loads persisted events on first process call', async () => {
      const { deps, insertCalls, persistedBuffer } = createMockDeps();

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };
      persistedBuffer.push(event);

      const processor = createPreferenceBatchProcessor(deps);

      expect(processor.getBufferedCount()).toBe(0);

      await processor.process();

      expect(deps.getBufferedEvents).toHaveBeenCalled();
      expect(insertCalls).toHaveLength(1);
      expect(insertCalls[0]).toMatchObject({ label: 'tech', weight: 1.0 });
    });
  });

  describe('CUSUM integration', () => {
    it('normal mixed signals do NOT trigger CUSUM boost', async () => {
      const { deps, insertCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const events: EngagementEvent[] = [
        { type: 'positive', topics: ['tech'], url: 'https://example.com/1', timestamp: Date.now() },
        { type: 'negative', topics: ['sports'], url: 'https://example.com/2', timestamp: Date.now() },
        { type: 'positive', topics: ['ai'], url: 'https://example.com/3', timestamp: Date.now() },
        { type: 'negative', topics: ['news'], url: 'https://example.com/4', timestamp: Date.now() },
        { type: 'positive', topics: ['ml'], url: 'https://example.com/5', timestamp: Date.now() },
      ];

      for (const event of events) {
        await processor.buffer(event);
      }

      await processor.process();

      expect(insertCalls).toHaveLength(5);
      expect(insertCalls[0]).toMatchObject({ label: 'tech', weight: 1.0 });
      expect(insertCalls[1]).toMatchObject({ label: 'sports', weight: -1.0 });
      expect(insertCalls[2]).toMatchObject({ label: 'ai', weight: 1.0 });
      expect(insertCalls[3]).toMatchObject({ label: 'news', weight: -1.0 });
      expect(insertCalls[4]).toMatchObject({ label: 'ml', weight: 1.0 });
    });

    it('sustained positive bursts across batches triggers CUSUM boost', async () => {
      const { deps, insertCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      for (let batch = 0; batch < 10; batch++) {
        await processor.buffer({
          type: 'positive',
          topics: [`topic${batch}`],
          url: `https://example.com/${batch}`,
          timestamp: Date.now(),
        });
        await processor.process();
      }

      expect(insertCalls).toHaveLength(10);

      for (let i = 0; i < 8; i++) {
        expect(insertCalls[i]!.weight).toBe(1.0);
      }

      expect(insertCalls[8]!.weight).toBe(2.0);

      expect(insertCalls[9]!.weight).toBe(1.0);
    });

    it('CUSUM state persisted after batch processing', async () => {
      const { deps } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(deps.persistCusumState).toHaveBeenCalled();
    });

    it('CUSUM state loaded on startup (cold start with existing state)', async () => {
      const mockDeps = createMockDeps();

      mockDeps.cusumState = { gPlus: 2.5, gMinus: 0.0 };

      const processor = createPreferenceBatchProcessor(mockDeps.deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(mockDeps.deps.getCusumState).toHaveBeenCalled();
    });

    it('undefined CUSUM state on cold start handled gracefully', async () => {
      const { deps } = createMockDeps();

      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(deps.persistCusumState).toHaveBeenCalled();
    });
  });
});
