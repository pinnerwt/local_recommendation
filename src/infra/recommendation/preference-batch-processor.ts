import { createCUSUMDetector } from './cusum-detector.ts';

export interface EngagementEvent {
  type: 'positive' | 'negative';
  topics: string[];
  url: string;
  timestamp: number;
  emotions?: Record<string, number>;
}

export interface PreferenceBatchDeps {
  embedTexts: (texts: string[]) => Promise<number[][]>;
  insertVectorEntry: (label: string, weight: number, embedding: number[]) => Promise<void>;
  getBufferedEvents: () => Promise<EngagementEvent[]>;
  clearBuffer: () => Promise<void>;
  persistBuffer: (events: EngagementEvent[]) => Promise<void>;
  getCusumState?: () => Promise<{ gPlus: number; gMinus: number } | undefined>;
  persistCusumState?: (state: { gPlus: number; gMinus: number }) => Promise<void>;
}

export interface PreferenceBatchProcessor {
  buffer(event: EngagementEvent): Promise<void>;
  process(): Promise<void>;
  getBufferedCount(): number;
}

export function createPreferenceBatchProcessor(
  deps: PreferenceBatchDeps,
): PreferenceBatchProcessor {
  let inMemoryBuffer: EngagementEvent[] = [];
  let loaded = false;

  async function ensureLoaded(): Promise<void> {
    if (loaded) return;
    const persistedEvents = await deps.getBufferedEvents();
    if (persistedEvents.length > 0) {
      inMemoryBuffer = persistedEvents;
    }
    loaded = true;
  }

  async function buffer(event: EngagementEvent): Promise<void> {
    await ensureLoaded();
    inMemoryBuffer.push(event);
    await deps.persistBuffer(inMemoryBuffer);
  }

  async function process(): Promise<void> {
    await ensureLoaded();

    if (inMemoryBuffer.length === 0) {
      return;
    }

    const cusum = createCUSUMDetector({ threshold: 4.0, drift: 0.5 });
    const savedState = await deps.getCusumState?.();
    if (savedState) cusum.loadState(savedState);

    let positiveCount = 0;
    let negativeCount = 0;
    for (const event of inMemoryBuffer) {
      if (event.type === 'positive') positiveCount++;
      else negativeCount++;
    }
    const total = positiveCount + negativeCount;
    const netSignal = total > 0 ? (positiveCount - negativeCount) / total : 0;
    const boosted = cusum.update(netSignal);

    let processedCount = 0;

    try {
      for (const event of inMemoryBuffer) {
        const baseDelta = event.type === 'positive' ? 1.0 : -1.0;
        const delta = boosted ? baseDelta * 2.0 : baseDelta;

        const embeddings = await deps.embedTexts(event.topics);
        for (let i = 0; i < event.topics.length; i++) {
          await deps.insertVectorEntry(event.topics[i]!, delta, embeddings[i]!);
        }

        processedCount++;
      }

      inMemoryBuffer = [];
      await deps.clearBuffer();
    } catch (error) {
      const remainingEvents = inMemoryBuffer.slice(processedCount);
      inMemoryBuffer = remainingEvents;
      await deps.persistBuffer(remainingEvents);
      throw error;
    } finally {
      await deps.persistCusumState?.(cusum.getState());
    }
  }

  function getBufferedCount(): number {
    return inMemoryBuffer.length;
  }

  return { buffer, process, getBufferedCount };
}
