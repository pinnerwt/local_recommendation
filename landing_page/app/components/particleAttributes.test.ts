import { describe, it, expect } from 'bun:test';
import { buildParticleAttributes } from './particleAttributes';

const COUNT = 100;

describe('buildParticleAttributes', () => {
  const attrs = buildParticleAttributes(COUNT);

  it('returns positions as Float32Array of length count*3', () => {
    expect(attrs.positions).toBeInstanceOf(Float32Array);
    expect(attrs.positions.length).toBe(COUNT * 3);
  });

  it('returns randoms as Float32Array of length count', () => {
    expect(attrs.randoms).toBeInstanceOf(Float32Array);
    expect(attrs.randoms.length).toBe(COUNT);
  });

  it('returns indices as Float32Array of length count', () => {
    expect(attrs.indices).toBeInstanceOf(Float32Array);
    expect(attrs.indices.length).toBe(COUNT);
  });

  it('positions are within spherical volume (radius 0–5)', () => {
    for (let i = 0; i < COUNT; i++) {
      const x = attrs.positions[i * 3]!;
      const y = attrs.positions[i * 3 + 1]!;
      const z = attrs.positions[i * 3 + 2]!;
      const r = Math.sqrt(x * x + y * y + z * z);
      expect(r).toBeLessThanOrEqual(5);
    }
  });

  it('randoms are in [0, 1]', () => {
    for (let i = 0; i < COUNT; i++) {
      expect(attrs.randoms[i]).toBeGreaterThanOrEqual(0);
      expect(attrs.randoms[i]).toBeLessThanOrEqual(1);
    }
  });

  it('indices are sequential 0..count-1', () => {
    for (let i = 0; i < COUNT; i++) {
      expect(attrs.indices[i]).toBe(i);
    }
  });
});
