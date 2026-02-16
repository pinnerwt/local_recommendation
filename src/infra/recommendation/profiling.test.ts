import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import type { UserSignal } from '../messaging/contracts.ts';
import {
  SignalCollector,
  type SignalReporter,
} from './signal-collector.ts';
import {
  TemporalPatternDetector,
  type TemporalPattern,
  type BrowsingEvent,
} from './temporal-patterns.ts';
import {
  FeedbackTracker,
  type FeedbackEntry,
} from './feedback-tracker.ts';

describe('SignalCollector', () => {
  let reporter: SignalReporter;
  let reportMock: ReturnType<typeof mock>;
  let collector: SignalCollector;

  beforeEach(() => {
    reportMock = mock(async (_signal: UserSignal) => {});
    reporter = { report: reportMock };
    collector = new SignalCollector(reporter, {
      url: 'https://example.com/article',
      domain: 'example.com',
    });
  });

  it('reports dwell time signal on stop', () => {
    collector.startDwellTracking(1000);
    collector.stopDwellTracking(6000);

    expect(reportMock).toHaveBeenCalledTimes(1);
    const signal = reportMock.mock.calls[0]?.[0] as UserSignal;
    expect(signal.type).toBe('dwell');
    expect(signal.value).toBe(5000);
    expect(signal.url).toBe('https://example.com/article');
    expect(signal.domain).toBe('example.com');
  });

  it('reports scroll depth as percentage', () => {
    collector.reportScrollDepth(75);

    expect(reportMock).toHaveBeenCalledTimes(1);
    const signal = reportMock.mock.calls[0]?.[0] as UserSignal;
    expect(signal.type).toBe('scroll');
    expect(signal.value).toBe(75);
  });

  it('reports click count', () => {
    collector.reportClick();
    collector.reportClick();
    collector.reportClick();

    expect(reportMock).toHaveBeenCalledTimes(3);
    const lastSignal = reportMock.mock.calls[2]?.[0] as UserSignal;
    expect(lastSignal.type).toBe('click');
    expect(lastSignal.value).toBe(3);
  });

  it('detects quick bounce within 5 seconds', () => {
    collector.startDwellTracking(1000);
    collector.stopDwellTracking(4000);

    const signals = reportMock.mock.calls.map((c) => c[0] as UserSignal);
    const bounceSignal = signals.find((s) => s.type === 'bounce');
    expect(bounceSignal).toBeDefined();
    expect(bounceSignal!.value).toBe(1);
  });

  it('does not report bounce if dwell > 5 seconds', () => {
    collector.startDwellTracking(1000);
    collector.stopDwellTracking(7000);

    const signals = reportMock.mock.calls.map((c) => c[0] as UserSignal);
    const bounceSignal = signals.find((s) => s.type === 'bounce');
    expect(bounceSignal).toBeUndefined();
  });

  it('reports return visit with count', () => {
    collector.reportReturnVisit(3);

    expect(reportMock).toHaveBeenCalledTimes(1);
    const signal = reportMock.mock.calls[0]?.[0] as UserSignal;
    expect(signal.type).toBe('return-visit');
    expect(signal.value).toBe(3);
  });
});

describe('TemporalPatternDetector', () => {
  let detector: TemporalPatternDetector;

  function hashString(s: string): number {
    let hash = 0;
    for (let i = 0; i < s.length; i++) {
      hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
    }
    return Math.abs(hash);
  }

  function makeEmbeddingVector(seed: number): number[] {
    const vec = new Array(384).fill(0);
    const startIdx = (seed * 7) % 384;
    vec[startIdx] = 1;
    vec[(startIdx + 1) % 384] = Math.sin(seed);
    vec[(startIdx + 2) % 384] = Math.cos(seed);
    const norm = Math.sqrt(vec.reduce((sum: number, v: number) => sum + v * v, 0));
    for (let i = 0; i < 384; i++) vec[i] /= norm;
    return vec;
  }

  const mockEmbedTexts = async (texts: string[]) =>
    texts.map((t) => makeEmbeddingVector(hashString(t)));

  beforeEach(() => {
    detector = new TemporalPatternDetector({ embedTexts: mockEmbedTexts });
  });

  function createEvents(
    count: number,
    hour: number,
    day: number,
    topics: string[],
  ): BrowsingEvent[] {
    const baseTime = new Date(2026, 1, 2 + day, hour, 0, 0).getTime();
    return Array.from({ length: count }, (_, i) => ({
      timestamp: baseTime + i * 7 * 24 * 60 * 60 * 1000,
      topics,
      domain: 'docs.example.com',
    }));
  }

  it('detects pattern with >=5 occurrences', async () => {
    const events = createEvents(6, 10, 1, ['technical-docs']);
    const patterns = await detector.detect(events);
    expect(patterns.length).toBeGreaterThanOrEqual(1);
    expect(patterns[0]!.topics).toContain('technical-docs');
  });

  it('does not surface pattern with fewer than 5 occurrences', async () => {
    const events = createEvents(3, 10, 1, ['tech']);
    const patterns = await detector.detect(events);
    expect(patterns).toHaveLength(0);
  });

  it('requires minimum 0.7 confidence', async () => {
    const events = createEvents(5, 10, 1, ['docs']);
    const patterns = await detector.detect(events);
    for (const p of patterns) {
      expect(p.confidence).toBeGreaterThanOrEqual(0.7);
    }
  });

  it('groups by time slot and day of week', async () => {
    const mondayMorning = createEvents(6, 9, 0, ['news']);
    const patterns = await detector.detect(mondayMorning);
    if (patterns.length > 0) {
      expect(patterns[0]!.timeSlot).toBeDefined();
      expect(patterns[0]!.days.length).toBeGreaterThan(0);
    }
  });

  it('applies 2-week decay to old events', async () => {
    const now = Date.now();
    const oldEvents: BrowsingEvent[] = Array.from({ length: 10 }, (_, i) => ({
      timestamp: now - (30 + i) * 24 * 60 * 60 * 1000,
      topics: ['stale-topic'],
      domain: 'old.com',
    }));
    const patterns = await detector.detect(oldEvents, { decayDays: 14, now });
    expect(patterns).toHaveLength(0);
  });
});

describe('FeedbackTracker', () => {
  let tracker: FeedbackTracker;

  beforeEach(() => {
    tracker = new FeedbackTracker();
  });

  it('records positive feedback', () => {
    tracker.record({ type: 'positive', topics: ['react'], timestamp: Date.now() });
    expect(tracker.getEntries()).toHaveLength(1);
    expect(tracker.getEntries()[0]!.type).toBe('positive');
  });

  it('records negative feedback', () => {
    tracker.record({ type: 'negative', topics: ['ads'], timestamp: Date.now() });
    expect(tracker.getEntries()).toHaveLength(1);
    expect(tracker.getEntries()[0]!.type).toBe('negative');
  });

  it('computes weight of 1.0 for fresh feedback', () => {
    const now = Date.now();
    tracker.record({ type: 'positive', topics: ['ts'], timestamp: now });
    const weight = tracker.getDecayedWeight(tracker.getEntries()[0]!, now);
    expect(weight).toBeCloseTo(1.0, 2);
  });

  it('reduces weight by 50% after 30 days (half-life)', () => {
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    tracker.record({ type: 'positive', topics: ['ts'], timestamp: now - thirtyDaysMs });
    const weight = tracker.getDecayedWeight(tracker.getEntries()[0]!, now);
    expect(weight).toBeCloseTo(0.5, 1);
  });

  it('reduces weight by 75% after 60 days', () => {
    const sixtyDaysMs = 60 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    tracker.record({ type: 'positive', topics: ['ts'], timestamp: now - sixtyDaysMs });
    const weight = tracker.getDecayedWeight(tracker.getEntries()[0]!, now);
    expect(weight).toBeCloseTo(0.25, 1);
  });

  it('aggregates topic scores with decay', () => {
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    tracker.record({ type: 'positive', topics: ['react', 'ts'], timestamp: now });
    tracker.record({ type: 'negative', topics: ['react'], timestamp: now - thirtyDaysMs });

    const scores = tracker.getTopicScores(now);
    expect(scores.react).toBeCloseTo(1.0 - 0.5, 1);
    expect(scores.ts).toBeCloseTo(1.0, 1);
  });
});
