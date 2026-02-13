import { describe, it, expect } from 'bun:test';
import { fragmentShader } from './fragmentShader.glsl';

describe('fragmentShader', () => {
  it('contains discard for point sprite mask', () => {
    expect(fragmentShader).toContain('discard');
  });

  it('assigns gl_FragColor', () => {
    expect(fragmentShader).toContain('gl_FragColor');
  });

  it('contains teal color vector', () => {
    expect(fragmentShader).toContain('vec3(0.392, 0.882, 0.843)');
  });

  it('uses mix for color interpolation', () => {
    expect(fragmentShader).toContain('mix(');
  });

  it('uses uTransition for color blending', () => {
    expect(fragmentShader).toContain('uTransition');
  });
});
