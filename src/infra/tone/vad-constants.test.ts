import { describe, it, expect } from 'bun:test';
import { EMOTION_LABELS } from './types.ts';
import { EMOTION_VALENCE, EMOTION_INTENSITY } from './vad-constants.ts';

describe('EMOTION_VALENCE', () => {
  it('has exactly 28 entries matching EMOTION_LABELS', () => {
    expect(Object.keys(EMOTION_VALENCE)).toHaveLength(28);
    for (const label of EMOTION_LABELS) {
      expect(EMOTION_VALENCE).toHaveProperty(label);
    }
  });

  it('all values are in [0, 1]', () => {
    for (const [label, value] of Object.entries(EMOTION_VALENCE)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('joy has highest valence (0.980)', () => {
    expect(EMOTION_VALENCE['joy']).toBe(0.980);
    for (const [label, value] of Object.entries(EMOTION_VALENCE)) {
      if (label !== 'joy') {
        expect(value).toBeLessThanOrEqual(EMOTION_VALENCE['joy']!);
      }
    }
  });

  it('sadness has lowest valence (0.052)', () => {
    expect(EMOTION_VALENCE['sadness']).toBe(0.052);
    for (const [label, value] of Object.entries(EMOTION_VALENCE)) {
      if (label !== 'sadness') {
        expect(value).toBeGreaterThanOrEqual(EMOTION_VALENCE['sadness']!);
      }
    }
  });

  it('neutral has mid-range valence (~0.469)', () => {
    expect(EMOTION_VALENCE['neutral']).toBe(0.469);
    expect(EMOTION_VALENCE['neutral']).toBeGreaterThan(0.4);
    expect(EMOTION_VALENCE['neutral']).toBeLessThan(0.5);
  });

  it('positive emotions have higher valence than negative ones', () => {
    expect(EMOTION_VALENCE['joy']!).toBeGreaterThan(EMOTION_VALENCE['anger']!);
    expect(EMOTION_VALENCE['love']!).toBeGreaterThan(EMOTION_VALENCE['fear']!);
    expect(EMOTION_VALENCE['gratitude']!).toBeGreaterThan(EMOTION_VALENCE['sadness']!);
  });
});

describe('EMOTION_INTENSITY', () => {
  it('has exactly 28 entries matching EMOTION_LABELS', () => {
    expect(Object.keys(EMOTION_INTENSITY)).toHaveLength(28);
    for (const label of EMOTION_LABELS) {
      expect(EMOTION_INTENSITY).toHaveProperty(label);
    }
  });

  it('all values are in (0, 1]', () => {
    for (const [, value] of Object.entries(EMOTION_INTENSITY)) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('primary emotions have intensity >= 0.9', () => {
    expect(EMOTION_INTENSITY['love']).toBeGreaterThanOrEqual(0.9);
    expect(EMOTION_INTENSITY['anger']).toBeGreaterThanOrEqual(0.9);
    expect(EMOTION_INTENSITY['grief']).toBeGreaterThanOrEqual(0.9);
  });

  it('tertiary emotions have intensity <= 0.4', () => {
    expect(EMOTION_INTENSITY['confusion']).toBeLessThanOrEqual(0.4);
    expect(EMOTION_INTENSITY['realization']).toBeLessThanOrEqual(0.4);
  });

  it('neutral has lowest intensity (0.1)', () => {
    expect(EMOTION_INTENSITY['neutral']).toBe(0.1);
    for (const [label, value] of Object.entries(EMOTION_INTENSITY)) {
      if (label !== 'neutral') {
        expect(value).toBeGreaterThanOrEqual(EMOTION_INTENSITY['neutral']!);
      }
    }
  });
});
