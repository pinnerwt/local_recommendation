import { clusterByEmbedding } from '../vector-store/embedding-cluster.ts';

export interface BrowsingEvent {
  timestamp: number;
  topics: string[];
  domain: string;
}

export interface TemporalPattern {
  timeSlot: string;
  days: string[];
  topics: string[];
  confidence: number;
}

export interface DetectorDeps {
  embedTexts: (texts: string[]) => Promise<number[][]>;
}

interface DetectOptions {
  decayDays?: number;
  now?: number;
}

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MIN_OCCURRENCES = 5;
const MIN_CONFIDENCE = 0.7;
const DEFAULT_DECAY_DAYS = 14;
const SLOT_SIZE_HOURS = 2;
const TOPIC_CLUSTER_THRESHOLD = 0.7;

export class TemporalPatternDetector {
  constructor(private readonly deps: DetectorDeps) {}

  async detect(events: BrowsingEvent[], options: DetectOptions = {}): Promise<TemporalPattern[]> {
    const now = options.now ?? Date.now();
    const decayDays = options.decayDays ?? DEFAULT_DECAY_DAYS;
    const decayMs = decayDays * 24 * 60 * 60 * 1000;

    const relevant = events.filter((e) => now - e.timestamp < decayMs);
    if (relevant.length < MIN_OCCURRENCES) return [];

    const buckets = this.bucketize(relevant);
    return this.extractPatterns(buckets, relevant.length);
  }

  private bucketize(events: BrowsingEvent[]): Map<string, BrowsingEvent[]> {
    const buckets = new Map<string, BrowsingEvent[]>();

    for (const event of events) {
      const date = new Date(event.timestamp);
      const hour = date.getHours();
      const slotStart = Math.floor(hour / SLOT_SIZE_HOURS) * SLOT_SIZE_HOURS;
      const slotEnd = slotStart + SLOT_SIZE_HOURS;
      const timeSlot = `${String(slotStart).padStart(2, '0')}:00-${String(slotEnd).padStart(2, '0')}:00`;
      const day = DAY_NAMES[date.getDay()]!;
      const key = `${timeSlot}|${day}`;

      const bucket = buckets.get(key) ?? [];
      bucket.push(event);
      buckets.set(key, bucket);
    }

    return buckets;
  }

  private async extractPatterns(
    buckets: Map<string, BrowsingEvent[]>,
    totalEvents: number,
  ): Promise<TemporalPattern[]> {
    const slotGroups = new Map<string, { days: Set<string>; events: BrowsingEvent[] }>();

    for (const [key, events] of buckets) {
      const [timeSlot, day] = key.split('|') as [string, string];
      const group = slotGroups.get(timeSlot) ?? { days: new Set(), events: [] };
      group.days.add(day);
      group.events.push(...events);
      slotGroups.set(timeSlot, group);
    }

    const patterns: TemporalPattern[] = [];

    for (const [timeSlot, group] of slotGroups) {
      if (group.events.length < MIN_OCCURRENCES) continue;

      const confidence = group.events.length / totalEvents;
      if (confidence < MIN_CONFIDENCE) continue;

      const allTopics: string[] = [];
      for (const event of group.events) {
        for (const topic of event.topics) {
          allTopics.push(topic);
        }
      }

      if (allTopics.length === 0) continue;

      const unique = [...new Set(allTopics)];
      const embeddings = await this.deps.embedTexts(unique);
      const clusters = clusterByEmbedding(unique, embeddings, TOPIC_CLUSTER_THRESHOLD);

      const topics = clusters
        .slice(0, 5)
        .map((c) => c.representative);

      patterns.push({
        timeSlot,
        days: [...group.days],
        topics,
        confidence,
      });
    }

    return patterns;
  }
}
