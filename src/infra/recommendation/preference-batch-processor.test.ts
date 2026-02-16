import { describe, it, expect, mock } from 'bun:test';
import {
  createPreferenceBatchProcessor,
  type EngagementEvent,
  type PreferenceBatchDeps,
} from './preference-batch-processor';

describe('PreferenceBatchProcessor', () => {
  function createMockDeps(): {
    deps: PreferenceBatchDeps;
    adjustWeightCalls: Array<{ topic: string; delta: number }>;
    persistedBuffer: EngagementEvent[];
    clearBufferCallCount: { count: number };
    cusumState: { gPlus: number; gMinus: number } | undefined;
  } {
    const adjustWeightCalls: Array<{ topic: string; delta: number }> = [];
    const persistedBuffer: EngagementEvent[] = [];
    const clearBufferCallCount = { count: 0 };
    let cusumState: { gPlus: number; gMinus: number } | undefined = undefined;

    const deps: PreferenceBatchDeps = {
      adjustWeight: mock(async (topic: string, delta: number) => {
        adjustWeightCalls.push({ topic, delta });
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

    return { deps, adjustWeightCalls, persistedBuffer, clearBufferCallCount, cusumState };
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
    it('calls adjustWeight for each topic in each event', async () => {
      const { deps, adjustWeightCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech', 'ai', 'ml'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(adjustWeightCalls).toHaveLength(3);
      expect(adjustWeightCalls).toContainEqual({ topic: 'tech', delta: 1.0 });
      expect(adjustWeightCalls).toContainEqual({ topic: 'ai', delta: 1.0 });
      expect(adjustWeightCalls).toContainEqual({ topic: 'ml', delta: 1.0 });
    });

    it('processes positive events with +1.0 delta', async () => {
      const { deps, adjustWeightCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(adjustWeightCalls).toHaveLength(1);
      expect(adjustWeightCalls[0]).toEqual({ topic: 'tech', delta: 1.0 });
    });

    it('processes negative events with -1.0 delta', async () => {
      const { deps, adjustWeightCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'negative',
        topics: ['sports'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor.buffer(event);
      await processor.process();

      expect(adjustWeightCalls).toHaveLength(1);
      expect(adjustWeightCalls[0]).toEqual({ topic: 'sports', delta: -1.0 });
    });

    it('processes multiple events in batch', async () => {
      const { deps, adjustWeightCalls } = createMockDeps();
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

      expect(adjustWeightCalls).toHaveLength(3);
      expect(adjustWeightCalls).toContainEqual({ topic: 'tech', delta: 1.0 });
      expect(adjustWeightCalls).toContainEqual({ topic: 'ai', delta: 1.0 });
      expect(adjustWeightCalls).toContainEqual({ topic: 'sports', delta: -1.0 });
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
      const { deps, adjustWeightCalls, clearBufferCallCount } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      await processor.process();

      expect(adjustWeightCalls).toHaveLength(0);
      expect(clearBufferCallCount.count).toBe(0);
    });

    it('handles partial failure by keeping remaining events in buffer', async () => {
      const { deps, adjustWeightCalls, persistedBuffer } = createMockDeps();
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

      // Make adjustWeight fail on the second event
      let callCount = 0;
      deps.adjustWeight = mock(async (topic: string, delta: number) => {
        adjustWeightCalls.push({ topic, delta });
        callCount++;
        if (callCount === 2) {
          throw new Error('Simulated failure');
        }
      });

      await expect(processor.process()).rejects.toThrow('Simulated failure');

      // First event should be processed, remaining events should stay in buffer
      expect(adjustWeightCalls).toHaveLength(2);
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

      // First processor instance
      const processor1 = createPreferenceBatchProcessor(deps);

      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech', 'ai'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };

      await processor1.buffer(event);
      expect(persistedBuffer).toHaveLength(1);

      // Simulate worker restart - create new processor instance
      const processor2 = createPreferenceBatchProcessor(deps);

      // New processor should load from storage
      expect(processor2.getBufferedCount()).toBe(0); // Initially empty

      // After initialization (simulated by calling process or explicit load)
      // For this test, we'll verify that getBufferedEvents is called during process
      const adjustWeightCalls: Array<{ topic: string; delta: number }> = [];
      deps.adjustWeight = mock(async (topic: string, delta: number) => {
        adjustWeightCalls.push({ topic, delta });
      });

      await processor2.process();

      // Should have loaded and processed the persisted event
      expect(deps.getBufferedEvents).toHaveBeenCalled();
      expect(adjustWeightCalls).toHaveLength(2);
      expect(adjustWeightCalls).toContainEqual({ topic: 'tech', delta: 1.0 });
      expect(adjustWeightCalls).toContainEqual({ topic: 'ai', delta: 1.0 });
    });

    it('loads persisted events on first process call', async () => {
      const { deps, persistedBuffer, adjustWeightCalls } = createMockDeps();

      // Pre-populate storage (simulating previous session)
      const event: EngagementEvent = {
        type: 'positive',
        topics: ['tech'],
        url: 'https://example.com',
        timestamp: Date.now(),
      };
      persistedBuffer.push(event);

      // Create new processor
      const processor = createPreferenceBatchProcessor(deps);

      // Initially shows 0 (not loaded yet)
      expect(processor.getBufferedCount()).toBe(0);

      // Process should load from storage
      await processor.process();

      expect(deps.getBufferedEvents).toHaveBeenCalled();
      expect(adjustWeightCalls).toHaveLength(1);
      expect(adjustWeightCalls[0]).toEqual({ topic: 'tech', delta: 1.0 });
    });
  });

  describe('CUSUM integration', () => {
    it('normal mixed signals do NOT trigger CUSUM boost', async () => {
      const { deps, adjustWeightCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      // Alternate positive/negative events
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

      // All deltas should be standard ±1.0 (no boosting)
      expect(adjustWeightCalls).toHaveLength(5);
      expect(adjustWeightCalls[0]).toEqual({ topic: 'tech', delta: 1.0 });
      expect(adjustWeightCalls[1]).toEqual({ topic: 'sports', delta: -1.0 });
      expect(adjustWeightCalls[2]).toEqual({ topic: 'ai', delta: 1.0 });
      expect(adjustWeightCalls[3]).toEqual({ topic: 'news', delta: -1.0 });
      expect(adjustWeightCalls[4]).toEqual({ topic: 'ml', delta: 1.0 });
    });

    it('sustained positive burst triggers CUSUM boost', async () => {
      const { deps, adjustWeightCalls } = createMockDeps();
      const processor = createPreferenceBatchProcessor(deps);

      // 12 consecutive positive events
      const events: EngagementEvent[] = [];
      for (let i = 0; i < 12; i++) {
        events.push({
          type: 'positive',
          topics: [`topic${i}`],
          url: `https://example.com/${i}`,
          timestamp: Date.now(),
        });
      }

      for (const event of events) {
        await processor.buffer(event);
      }

      await processor.process();

      expect(adjustWeightCalls).toHaveLength(12);

      // Check that some deltas are boosted (2.0 instead of 1.0)
      const boostedCalls = adjustWeightCalls.filter(call => call.delta === 2.0);
      expect(boostedCalls.length).toBeGreaterThan(0);

      // First few should be 1.0, later ones should be 2.0
      const firstFewDeltas = adjustWeightCalls.slice(0, 8).map(c => c.delta);
      const lastFewDeltas = adjustWeightCalls.slice(8).map(c => c.delta);
      
      // First few should all be 1.0
      expect(firstFewDeltas.every(d => d === 1.0)).toBe(true);
      
      // Last few should all be 2.0 (boosted)
      expect(lastFewDeltas.every(d => d === 2.0)).toBe(true);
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

      // persistCusumState should have been called
      expect(deps.persistCusumState).toHaveBeenCalled();
    });

    it('CUSUM state loaded on startup (cold start with existing state)', async () => {
      const mockDeps = createMockDeps();
      
      // Pre-set CUSUM state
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

      // getCusumState should have been called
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
