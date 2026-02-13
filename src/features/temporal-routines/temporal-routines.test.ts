import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  WorkspacePreparer,
  type PrepareOptions,
  type WorkspacePreparerDeps,
} from './workspace-preparer.ts';
import {
  DigitalConcierge,
  type ConciergeDeps,
} from './concierge.ts';
import type { TemporalPattern } from '../../infra/recommendation/temporal-patterns.ts';

describe('WorkspacePreparer', () => {
  let deps: WorkspacePreparerDeps;
  let preparer: WorkspacePreparer;
  let now = new Date(2026, 0, 5, 8, 56, 0, 0).getTime();

  const pattern: TemporalPattern = {
    timeSlot: '09:00-11:00',
    days: ['mon'],
    topics: ['deep-work', 'planning'],
    confidence: 0.91,
  };

  beforeEach(() => {
    now = new Date(2026, 0, 5, 8, 56, 0, 0).getTime();
    deps = {
      openTab: mock(async (_url: string) => {}),
      getUrlsForTopics: mock(async () => [
        'https://docs.example.com/focus',
        'https://tasks.example.com/today',
      ]),
      applyBreathingLight: mock(async (_tabUrl: string) => {}),
      isDomainMuted: mock(async (_domain: string) => false),
      getNow: mock(() => now),
    };
    preparer = new WorkspacePreparer(deps);
  });

  it('opens tabs for routine with confidence >0.8 when within 5min of time slot', async () => {
    await preparer.prepareForRoutine(pattern, 'example.com');

    expect(deps.getUrlsForTopics).toHaveBeenCalledWith(['deep-work', 'planning']);
    expect(deps.openTab).toHaveBeenCalledTimes(2);
    expect(deps.openTab).toHaveBeenCalledWith('https://docs.example.com/focus');
    expect(deps.openTab).toHaveBeenCalledWith('https://tasks.example.com/today');
  });

  it('does NOT open tabs if confidence <0.8', async () => {
    await preparer.prepareForRoutine({ ...pattern, confidence: 0.79 }, 'example.com');

    expect(deps.getUrlsForTopics).not.toHaveBeenCalled();
    expect(deps.openTab).not.toHaveBeenCalled();
  });

  it('does NOT open tabs if more than 5min before routine', async () => {
    now = new Date(2026, 0, 5, 8, 50, 0, 0).getTime();

    await preparer.prepareForRoutine(pattern, 'example.com');

    expect(deps.getUrlsForTopics).not.toHaveBeenCalled();
    expect(deps.openTab).not.toHaveBeenCalled();
  });

  it('applies breathing light to opened tabs', async () => {
    await preparer.prepareForRoutine(pattern, 'example.com');

    expect(deps.applyBreathingLight).toHaveBeenCalledTimes(2);
    expect(deps.applyBreathingLight).toHaveBeenCalledWith('https://docs.example.com/focus');
    expect(deps.applyBreathingLight).toHaveBeenCalledWith('https://tasks.example.com/today');
  });

  it('skips preparation if domain is muted', async () => {
    deps.isDomainMuted = mock(async () => true);
    preparer = new WorkspacePreparer(deps);

    await preparer.prepareForRoutine(pattern, 'example.com');

    expect(deps.isDomainMuted).toHaveBeenCalledWith('example.com');
    expect(deps.getUrlsForTopics).not.toHaveBeenCalled();
    expect(deps.openTab).not.toHaveBeenCalled();
    expect(deps.applyBreathingLight).not.toHaveBeenCalled();
  });

  it('uses lead time option when provided', async () => {
    const options: PrepareOptions = { leadTimeMinutes: 10 };
    now = new Date(2026, 0, 5, 8, 50, 0, 0).getTime();

    await preparer.prepareForRoutine(pattern, 'example.com', options);

    expect(deps.openTab).toHaveBeenCalledTimes(2);
  });
});

describe('DigitalConcierge', () => {
  let deps: ConciergeDeps;
  let concierge: DigitalConcierge;

  beforeEach(() => {
    deps = {
      sendNotification: mock(
        async (_title: string, _message: string, _clickAction?: string) => {},
      ),
      isRoutineNotificationEnabled: mock(async (_routineId: string) => true),
    };
    concierge = new DigitalConcierge(deps);
  });

  it('sends morning briefing notification when routine starts', async () => {
    await concierge.morningBriefing('routine-1');

    expect(deps.sendNotification).toHaveBeenCalledTimes(1);
    expect(deps.sendNotification).toHaveBeenCalledWith(
      'Morning Briefing',
      'Your routine is starting now. Ready to begin?',
      'open-routine:routine-1',
    );
  });

  it('does NOT send briefing if routine notifications disabled', async () => {
    deps.isRoutineNotificationEnabled = mock(async () => false);
    concierge = new DigitalConcierge(deps);

    await concierge.morningBriefing('routine-1');

    expect(deps.sendNotification).not.toHaveBeenCalled();
  });

  it('sends context-switch suggestion after 15min distraction', async () => {
    await concierge.contextSwitchSuggestion('routine-1', 15);

    expect(deps.sendNotification).toHaveBeenCalledTimes(1);
    expect(deps.sendNotification).toHaveBeenCalledWith(
      'Context Switch Suggestion',
      expect.stringContaining('15 minutes'),
      'open-routine:routine-1',
    );
  });

  it('does NOT send context-switch if <15min', async () => {
    await concierge.contextSwitchSuggestion('routine-1', 14);

    expect(deps.sendNotification).not.toHaveBeenCalled();
  });

  it('does NOT send context-switch if notifications disabled', async () => {
    deps.isRoutineNotificationEnabled = mock(async () => false);
    concierge = new DigitalConcierge(deps);

    await concierge.contextSwitchSuggestion('routine-1', 20);

    expect(deps.sendNotification).not.toHaveBeenCalled();
  });

  it('context-switch message includes distraction duration', async () => {
    await concierge.contextSwitchSuggestion('routine-1', 23);

    expect(deps.sendNotification).toHaveBeenCalledWith(
      'Context Switch Suggestion',
      expect.stringContaining('23 minutes'),
      'open-routine:routine-1',
    );
  });
});
