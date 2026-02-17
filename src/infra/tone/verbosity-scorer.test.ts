import { describe, it, expect } from 'bun:test';
import {
  computeVerbosity,
  computeColemanLiau,
  computeTypeTokenRatio,
} from './verbosity-scorer.ts';

describe('computeColemanLiau', () => {
  it('simple text returns low CLI', () => {
    expect(computeColemanLiau('Hi. Bye.')).toBeLessThan(0.2);
  });

  it('complex academic text returns high CLI', () => {
    const text =
      'The comprehensive investigation of socioeconomic determinants demonstrates substantial correlation between educational attainment and occupational stratification in contemporary metropolitan environments.';
    expect(computeColemanLiau(text)).toBeGreaterThan(0.5);
  });

  it('empty string returns 0', () => {
    expect(computeColemanLiau('')).toBe(0);
  });
});

describe('computeTypeTokenRatio', () => {
  it('all unique words returns 1', () => {
    expect(computeTypeTokenRatio('the quick brown fox')).toBe(1);
  });

  it('repeated words returns < 1', () => {
    expect(computeTypeTokenRatio('the the the the')).toBe(0.25);
  });

  it('empty returns 0', () => {
    expect(computeTypeTokenRatio('')).toBe(0);
  });
});

describe('computeVerbosity', () => {
  it('"Hi." returns < 0.2', () => {
    expect(computeVerbosity('Hi.')).toBeLessThan(0.2);
  });

  it('complex academic text returns > 0.5', () => {
    const text =
      'The comprehensive investigation of socioeconomic determinants demonstrates substantial correlation between educational attainment and occupational stratification in contemporary metropolitan environments. Furthermore, longitudinal analyses reveal persistent disparities across demographic categories.';
    expect(computeVerbosity(text)).toBeGreaterThan(0.5);
  });

  it('empty string returns 0', () => {
    expect(computeVerbosity('')).toBe(0);
  });

  it('single word returns 0', () => {
    expect(computeVerbosity('Hello')).toBe(0);
  });

  it('moderate text returns between 0 and 1', () => {
    const text =
      'I went to the store and bought some groceries. The weather was nice today.';
    const result = computeVerbosity(text);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(1);
  });
});
