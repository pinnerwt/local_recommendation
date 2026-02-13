import { describe, it, expect } from 'bun:test';
import { computeScrollTransition } from './useScrollTransition';

describe('computeScrollTransition', () => {
  it('returns 0 when scrollY is 0', () => {
    expect(computeScrollTransition(0, 2000, 800)).toBe(0);
  });

  it('returns 1 when scrolled to bottom', () => {
    expect(computeScrollTransition(1200, 2000, 800)).toBe(1);
  });

  it('applies easeOutCubic at midpoint', () => {
    const raw = 600 / 1200;
    const expected = 1 - (1 - raw) ** 3;
    expect(computeScrollTransition(600, 2000, 800)).toBeCloseTo(expected, 10);
  });

  it('clamps negative scrollY to 0', () => {
    expect(computeScrollTransition(-50, 2000, 800)).toBe(0);
  });

  it('clamps overscroll beyond max to 1', () => {
    expect(computeScrollTransition(1500, 2000, 800)).toBe(1);
  });

  it('returns 0 when scrollHeight equals innerHeight (no scrollable area)', () => {
    expect(computeScrollTransition(0, 800, 800)).toBe(0);
  });

  it('returns 0 when scrollHeight is less than innerHeight', () => {
    expect(computeScrollTransition(0, 400, 800)).toBe(0);
  });
});
