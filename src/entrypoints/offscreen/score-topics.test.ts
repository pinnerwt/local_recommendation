import { describe, it, expect, mock } from 'bun:test';
import { scoreTopics, type ScoreTopicsDeps } from './score-topics.ts';

describe('scoreTopics', () => {
  function makeDeps(scoreValue: number): ScoreTopicsDeps {
    return {
      embed: mock(async (texts: string[]) =>
        texts.map(() => [0.1, 0.2, 0.3]),
      ),
      score: mock(async (_embedding: number[]) => scoreValue),
    };
  }

  it('returns 0 for empty topics', async () => {
    const deps = makeDeps(0.5);
    const result = await scoreTopics([], deps);
    expect(result).toBe(0);
    expect(deps.embed).not.toHaveBeenCalled();
  });

  it('returns value in [-1, 1] with 1 topic', async () => {
    const deps = makeDeps(0.8);
    const result = await scoreTopics(['paragraph one'], deps);
    expect(result).toBeGreaterThanOrEqual(-1);
    expect(result).toBeLessThanOrEqual(1);
    expect(result).toBe(0.8);
  });

  it('returns value in [-1, 1] with 5 topics', async () => {
    const deps = makeDeps(0.6);
    const result = await scoreTopics(
      ['p1', 'p2', 'p3', 'p4', 'p5'],
      deps,
    );
    expect(result).toBeGreaterThanOrEqual(-1);
    expect(result).toBeLessThanOrEqual(1);
    expect(result).toBe(0.6);
  });

  it('returns value in [-1, 1] with 20 topics', async () => {
    const deps = makeDeps(0.3);
    const topics = Array.from({ length: 20 }, (_, i) => `paragraph ${i}`);
    const result = await scoreTopics(topics, deps);
    expect(result).toBeGreaterThanOrEqual(-1);
    expect(result).toBeLessThanOrEqual(1);
    expect(result).toBeCloseTo(0.3, 10);
  });

  it('averages scores correctly with mixed values', async () => {
    let callIndex = 0;
    const scores = [0.8, -0.4, 0.6];
    const deps: ScoreTopicsDeps = {
      embed: mock(async (texts: string[]) =>
        texts.map(() => [0.1, 0.2, 0.3]),
      ),
      score: mock(async (_embedding: number[]) => scores[callIndex++] as number),
    };
    const result = await scoreTopics(['a', 'b', 'c'], deps);
    const expected = (0.8 + -0.4 + 0.6) / 3;
    expect(result).toBeCloseTo(expected, 10);
    expect(result).toBeGreaterThanOrEqual(-1);
    expect(result).toBeLessThanOrEqual(1);
  });

  it('handles negative scores correctly', async () => {
    const deps = makeDeps(-0.7);
    const result = await scoreTopics(['neg1', 'neg2'], deps);
    expect(result).toBe(-0.7);
    expect(result).toBeGreaterThanOrEqual(-1);
    expect(result).toBeLessThanOrEqual(1);
  });
});
