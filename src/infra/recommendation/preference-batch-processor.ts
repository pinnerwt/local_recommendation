export interface EngagementEvent {
  type: 'positive' | 'negative';
  topics: string[];
  url: string;
  timestamp: number;
}

export interface PreferenceBatchDeps {
  adjustWeight: (topic: string, delta: number) => Promise<void>;
  getBufferedEvents: () => Promise<EngagementEvent[]>;
  clearBuffer: () => Promise<void>;
  persistBuffer: (events: EngagementEvent[]) => Promise<void>;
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

    let processedCount = 0;

    try {
      for (const event of inMemoryBuffer) {
        const delta = event.type === 'positive' ? 1.0 : -1.0;

        for (const topic of event.topics) {
          await deps.adjustWeight(topic, delta);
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
    }
  }

  function getBufferedCount(): number {
    return inMemoryBuffer.length;
  }

  return { buffer, process, getBufferedCount };
}
