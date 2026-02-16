import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  AttentionScoreTracker,
  type AttentionScoreDeps,
} from './attention-score.ts';
import {
  DistractionDetector,
  type DistractionDeps,
} from './distraction-detector.ts';
import {
  SectionDimmer,
  type DimmerDeps,
} from './section-dimmer.ts';
import { Highlighter } from './highlighter.ts';
import contentFilterModule from './index.ts';

describe('AttentionScoreTracker', () => {
  let deps: AttentionScoreDeps;
  let tracker: AttentionScoreTracker;

  beforeEach(() => {
    deps = {
      scoreTopics: mock(async () => 1.0),
      getPageTopics: mock(() => ['productivity', 'ai']),
    };
    tracker = new AttentionScoreTracker(deps);
  });

  it('maps vectorStore score 1.0 to attention score 100', async () => {
    const score = await tracker.computeInitialScore(['productivity', 'ai']);

    expect(score).toBe(100);
    expect(tracker.getScore()).toBe(100);
  });

  it('maps vectorStore score -1.0 to attention score 0', async () => {
    deps.scoreTopics = mock(async () => -1.0);
    tracker = new AttentionScoreTracker(deps);
    const score = await tracker.computeInitialScore(['sports']);

    expect(score).toBe(0);
  });

  it('cold start (score 0) maps to attention score 50', async () => {
    deps.scoreTopics = mock(async () => 0);
    tracker = new AttentionScoreTracker(deps);
    const score = await tracker.computeInitialScore(['unknown']);

    expect(score).toBe(50);
  });

  it('decreases score after 30s idle by one point every additional 10s', () => {
    const adjusted = tracker.adjustForIdle(50, 80);

    expect(adjusted).toBe(45);
    expect(tracker.getScore()).toBe(45);
  });

  it('does not decrease score before 30s idle', () => {
    expect(tracker.adjustForIdle(50, 29)).toBe(50);
    expect(tracker.adjustForIdle(50, 30)).toBe(50);
  });

  it('keeps score floor at 0', () => {
    const adjusted = tracker.adjustForIdle(2, 500);

    expect(adjusted).toBe(0);
  });
});

describe('DistractionDetector', () => {
  let deps: DistractionDeps;
  let detector: DistractionDetector;

  beforeEach(() => {
    deps = {
      onWarn: mock((_message: string) => {}),
    };
    detector = new DistractionDetector(deps);
  });

  it('triggers warning after 120s on section with score <30', () => {
    detector.tick(20, 120000);

    expect(detector.isWarning()).toBe(true);
  });

  it('does not warn if section score >70', () => {
    detector.tick(80, 300000);

    expect(detector.isWarning()).toBe(false);
    expect(deps.onWarn).not.toHaveBeenCalled();
  });

  it('does not warn if section score <30 but only 60s elapsed', () => {
    detector.tick(20, 60000);

    expect(detector.isWarning()).toBe(false);
    expect(deps.onWarn).not.toHaveBeenCalled();
  });

  it('reset clears warning state', () => {
    detector.tick(20, 120000);
    detector.reset();

    expect(detector.isWarning()).toBe(false);
  });

  it('warning message includes duration', () => {
    detector.tick(20, 120000);

    expect(deps.onWarn).toHaveBeenCalledWith(expect.stringContaining('2 minutes'));
  });

  it('triggers warning callback on threshold', () => {
    detector.tick(20, 120000);

    expect(deps.onWarn).toHaveBeenCalledTimes(1);
  });
});

describe('SectionDimmer', () => {
  let deps: DimmerDeps;
  let dimmer: SectionDimmer;

  beforeEach(() => {
    deps = {
      onFeedback: mock((_topic: string, _type: 'positive') => {}),
    };
    dimmer = new SectionDimmer(deps);
  });

  it('shouldDim returns true for score <30', () => {
    expect(dimmer.shouldDim(29)).toBe(true);
  });

  it('shouldDim returns false for score >=30', () => {
    expect(dimmer.shouldDim(30)).toBe(false);
    expect(dimmer.shouldDim(90)).toBe(false);
  });

  it('undim marks section as not dimmed', () => {
    dimmer.state.dimmedSections.set('section-1', true);

    dimmer.undim('section-1', 'deep-work');

    expect(dimmer.getDimState('section-1')).toBe(false);
  });

  it('undim triggers positive feedback for section topic', () => {
    dimmer.undim('section-1', 'deep-work');

    expect(deps.onFeedback).toHaveBeenCalledWith('deep-work', 'positive');
  });

  it('clearAll removes all dimming states', () => {
    dimmer.state.dimmedSections.set('section-1', true);
    dimmer.state.dimmedSections.set('section-2', true);

    dimmer.clearAll();

    expect(dimmer.state.dimmedSections.size).toBe(0);
  });

  it('getDimState returns true for dimmed sections', () => {
    dimmer.state.dimmedSections.set('section-1', true);

    expect(dimmer.getDimState('section-1')).toBe(true);
  });
});

describe('Highlighter', () => {
  let highlighter: Highlighter;

  beforeEach(() => {
    highlighter = new Highlighter();
  });

  it('addHighlight returns true for score >80', () => {
    const added = highlighter.addHighlight('section-1', 'Highly relevant to your goals', 81);

    expect(added).toBe(true);
  });

  it('addHighlight returns false for score <=80 and does not add highlight', () => {
    const added = highlighter.addHighlight('section-1', 'Somewhat relevant', 80);

    expect(added).toBe(false);
    expect(highlighter.isHighlighted('section-1')).toBe(false);
  });

  it('isHighlighted returns true after adding', () => {
    highlighter.addHighlight('section-1', 'Highly relevant to your goals', 95);

    expect(highlighter.isHighlighted('section-1')).toBe(true);
  });

  it('getReason returns the stored reason', () => {
    highlighter.addHighlight('section-1', 'Matches your active project context', 93);

    expect(highlighter.getReason('section-1')).toBe('Matches your active project context');
  });

  it('removeHighlight clears the highlight', () => {
    highlighter.addHighlight('section-1', 'Matches your active project context', 93);

    highlighter.removeHighlight('section-1');

    expect(highlighter.isHighlighted('section-1')).toBe(false);
  });

  it('clearAll removes all highlights', () => {
    highlighter.addHighlight('section-1', 'A', 90);
    highlighter.addHighlight('section-2', 'B', 91);

    highlighter.clearAll();

    expect(highlighter.isHighlighted('section-1')).toBe(false);
    expect(highlighter.isHighlighted('section-2')).toBe(false);
  });
});

describe('contentFilterModule', () => {
  it('exports feature module wiring with expected id and activation', () => {
    expect(contentFilterModule.id).toBe('content-filter');
    expect(contentFilterModule.shouldActivate('https://example.com', {
      url: 'https://example.com',
      domain: 'example.com',
    })).toBe(true);
  });
});
