import { describe, it, expect } from 'bun:test';
import { computeValence } from './sentiment-scorer.ts';

describe('computeValence', () => {
  it('joy-dominated returns > 0.8', () => {
    expect(computeValence({ joy: 0.9, neutral: 0.1 })).toBeGreaterThan(0.8);
  });

  it('anger-dominated returns < 0.2', () => {
    expect(computeValence({ anger: 0.8, annoyance: 0.5 })).toBeLessThan(0.2);
  });

  it('balanced emotions returns ≈ 0.5', () => {
    const result = computeValence({ joy: 0.5, sadness: 0.5 });
    expect(result).toBeGreaterThan(0.3);
    expect(result).toBeLessThan(0.7);
  });

  it('love vs approval intensity weighting', () => {
    const loveDominated = computeValence({ love: 0.5, disapproval: 0.5 });
    const approvalDominated = computeValence({ approval: 0.5, disapproval: 0.5 });
    expect(loveDominated).toBeGreaterThan(approvalDominated);
  });

  it('empty emotions returns 0.469 (neutral fallback)', () => {
    expect(computeValence({})).toBeCloseTo(0.469, 2);
  });

  it('all-zero scores returns 0.469', () => {
    expect(computeValence({ joy: 0, sadness: 0, neutral: 0 })).toBeCloseTo(0.469, 2);
  });

  it('DEFAULT_EMOTION_SCORES-like input returns ≈ 0.469', () => {
    const result = computeValence({ neutral: 0.5 });
    expect(result).toBeCloseTo(0.469, 1);
  });
});
