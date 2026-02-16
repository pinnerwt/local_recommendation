import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { TemporalPatternDetector } from '../../infra/recommendation/temporal-patterns.ts';
import type { BrowsingEvent, TemporalPattern } from '../../infra/recommendation/temporal-patterns.ts';
import { WorkspacePreparer, type WorkspacePreparerDeps } from './workspace-preparer.ts';
import { DigitalConcierge, type ConciergeDeps } from './concierge.ts';

describe('temporal routines background wiring', () => {
  const now = new Date(2026, 0, 5, 9, 56, 0, 0).getTime();

  function makeEvents(count: number, timeSlot: string): BrowsingEvent[] {
    const [startStr] = timeSlot.split('-');
    const [hourStr] = startStr!.split(':');
    const hour = Number.parseInt(hourStr!, 10);
    const events: BrowsingEvent[] = [];
    for (let i = 0; i < count; i++) {
      const day = new Date(2026, 0, 5 - i, hour, 30);
      events.push({
        timestamp: day.getTime(),
        topics: ['deep-work', 'planning'],
        domain: 'work.example.com',
      });
    }
    return events;
  }

  it('detects patterns and prepares workspace for qualifying routines', async () => {
    const detector = new TemporalPatternDetector({
      embedTexts: async (texts) => texts.map((_, i) => {
        const vec = new Array(384).fill(0);
        vec[i % 384] = 1;
        return vec;
      }),
    });
    const events = makeEvents(10, '10:00-12:00');
    const patterns = await detector.detect(events, { now });

    expect(patterns.length).toBeGreaterThan(0);

    const openTab = mock(async (_url: string) => {});
    const getUrlsForTopics = mock(async () => ['https://work.example.com/board']);
    const applyBreathingLight = mock(async (_url: string) => {});
    const isDomainMuted = mock(async () => false);

    const preparerDeps: WorkspacePreparerDeps = {
      openTab,
      getUrlsForTopics,
      applyBreathingLight,
      isDomainMuted,
      getNow: () => new Date(2026, 0, 5, 9, 56, 0, 0).getTime(),
    };
    const preparer = new WorkspacePreparer(preparerDeps);

    for (const pattern of patterns) {
      await preparer.prepareForRoutine(pattern, 'work.example.com');
    }

    expect(getUrlsForTopics).toHaveBeenCalled();
  });

  it('sends morning briefing for detected routine', async () => {
    const sendNotification = mock(async () => {});
    const isRoutineNotificationEnabled = mock(async () => true);
    const conciergeDeps: ConciergeDeps = {
      sendNotification,
      isRoutineNotificationEnabled,
    };
    const concierge = new DigitalConcierge(conciergeDeps);

    await concierge.morningBriefing('temporal-check');

    expect(sendNotification).toHaveBeenCalledWith(
      'Morning Briefing',
      expect.any(String),
      'open-routine:temporal-check',
    );
  });

  it('skips workspace preparation for muted domains', async () => {
    const openTab = mock(async (_url: string) => {});
    const preparerDeps: WorkspacePreparerDeps = {
      openTab,
      getUrlsForTopics: mock(async () => ['https://work.example.com']),
      applyBreathingLight: mock(async () => {}),
      isDomainMuted: mock(async () => true),
      getNow: () => now,
    };
    const preparer = new WorkspacePreparer(preparerDeps);

    const pattern: TemporalPattern = {
      timeSlot: '10:00-12:00',
      days: ['mon'],
      topics: ['deep-work'],
      confidence: 0.95,
    };

    await preparer.prepareForRoutine(pattern, 'work.example.com');

    expect(openTab).not.toHaveBeenCalled();
  });

  it('pattern detector returns empty for insufficient events', async () => {
    const detector = new TemporalPatternDetector({
      embedTexts: async (texts) => texts.map((_, i) => {
        const vec = new Array(384).fill(0);
        vec[i % 384] = 1;
        return vec;
      }),
    });
    const events = makeEvents(2, '10:00-12:00');
    const patterns = await detector.detect(events, { now });

    expect(patterns).toEqual([]);
  });
});
