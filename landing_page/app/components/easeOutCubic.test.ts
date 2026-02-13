import { describe, it, expect } from 'bun:test';
import { easeOutCubic, clamp } from './easeOutCubic';

describe('easeOutCubic', () => {
  it('returns 0 at t=0', () => {
    expect(easeOutCubic(0)).toBe(0);
  });

  it('returns 1 at t=1', () => {
    expect(easeOutCubic(1)).toBe(1);
  });

  it('returns 0.875 at t=0.5', () => {
    expect(easeOutCubic(0.5)).toBe(0.875);
  });

  it('is monotonically increasing from 0 to 1', () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const val = easeOutCubic(i / 100);
      expect(val).toBeGreaterThan(prev);
      prev = val;
    }
  });
});

describe('clamp', () => {
  it('clamps below min', () => {
    expect(clamp(-0.5, 0, 1)).toBe(0);
  });

  it('clamps above max', () => {
    expect(clamp(1.5, 0, 1)).toBe(1);
  });

  it('passes through values within range', () => {
    expect(clamp(0.5, 0, 1)).toBe(0.5);
  });

  it('returns min when value equals min', () => {
    expect(clamp(0, 0, 1)).toBe(0);
  });

  it('returns max when value equals max', () => {
    expect(clamp(1, 0, 1)).toBe(1);
  });
});
