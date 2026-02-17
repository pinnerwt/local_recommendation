import { describe, it, expect, beforeEach, mock } from 'bun:test';
import type { ClassificationPipeline, ToneClassifierDeps } from './types.ts';
import { DEFAULT_EMOTION_SCORES } from './types.ts';
import { createLocalToneClassifier, type LocalToneClassifier } from './tone-classifier.ts';

describe('createLocalToneClassifier', () => {
  let mockPipeline: ReturnType<typeof mock>;
  let deps: ToneClassifierDeps;
  let classifier: LocalToneClassifier;

  beforeEach(() => {
    mockPipeline = mock(async (_text: string, _opts?: { top_k: number | null }) => [
      { label: 'joy', score: 0.85 },
      { label: 'optimism', score: 0.6 },
      { label: 'neutral', score: 0.1 },
    ]);

    deps = {
      loadModel: mock(async () => mockPipeline as unknown as ClassificationPipeline),
    };

    classifier = createLocalToneClassifier(deps);
  });

  it('classify returns EmotionScores from mock pipeline', async () => {
    const result = await classifier.classify('I love this!');

    expect(result.joy).toBe(0.85);
    expect(result.optimism).toBe(0.6);
    expect(result.neutral).toBe(0.1);
  });

  it('lazy-loads model on first classify call', async () => {
    expect(deps.loadModel).not.toHaveBeenCalled();

    await classifier.classify('test');

    expect(deps.loadModel).toHaveBeenCalledTimes(1);
  });

  it('isReady returns false before init, true after', async () => {
    expect(classifier.isReady()).toBe(false);

    await classifier.initialize();

    expect(classifier.isReady()).toBe(true);
  });

  it('initialize is idempotent — calling twice loads model once', async () => {
    await classifier.initialize();
    await classifier.initialize();

    expect(deps.loadModel).toHaveBeenCalledTimes(1);
  });

  it('concurrent classify calls only load model once', async () => {
    const [r1, r2, r3] = await Promise.all([
      classifier.classify('a'),
      classifier.classify('b'),
      classifier.classify('c'),
    ]);

    expect(deps.loadModel).toHaveBeenCalledTimes(1);
    expect(r1.joy).toBe(0.85);
    expect(r2.joy).toBe(0.85);
    expect(r3.joy).toBe(0.85);
  });

  it('returns DEFAULT_EMOTION_SCORES on pipeline failure', async () => {
    const failingPipeline = mock(async () => {
      throw new Error('model crashed');
    });
    deps = {
      loadModel: mock(async () => failingPipeline as unknown as ClassificationPipeline),
    };
    classifier = createLocalToneClassifier(deps);

    const result = await classifier.classify('test');

    expect(result).toEqual(DEFAULT_EMOTION_SCORES);
  });

  it('converts pipeline array output to Record properly', async () => {
    mockPipeline = mock(async () => [
      { label: 'admiration', score: 0.9 },
      { label: 'caring', score: 0.3 },
    ]);
    deps = {
      loadModel: mock(async () => mockPipeline as unknown as ClassificationPipeline),
    };
    classifier = createLocalToneClassifier(deps);

    const result = await classifier.classify('great work');

    expect(result.admiration).toBe(0.9);
    expect(result.caring).toBe(0.3);
    expect(result.joy).toBeUndefined();
  });

  it('handles empty pipeline results gracefully', async () => {
    mockPipeline = mock(async () => []);
    deps = {
      loadModel: mock(async () => mockPipeline as unknown as ClassificationPipeline),
    };
    classifier = createLocalToneClassifier(deps);

    const result = await classifier.classify('');

    expect(result).toEqual({});
  });

  it('passes top_k: null to pipeline', async () => {
    await classifier.classify('test text');

    expect(mockPipeline).toHaveBeenCalledWith('test text', { top_k: null });
  });
});
