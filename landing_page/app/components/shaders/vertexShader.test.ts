import { describe, it, expect } from 'bun:test';
import { vertexShader } from './vertexShader.glsl';

describe('vertexShader', () => {
  it('contains uTime uniform', () => {
    expect(vertexShader).toContain('uniform float uTime');
  });

  it('contains uTransition uniform', () => {
    expect(vertexShader).toContain('uniform float uTransition');
  });

  it('contains uPointer uniform', () => {
    expect(vertexShader).toContain('uniform vec2 uPointer');
  });

  it('contains uPixelRatio uniform', () => {
    expect(vertexShader).toContain('uniform float uPixelRatio');
  });

  it('contains aRandom attribute', () => {
    expect(vertexShader).toContain('attribute float aRandom');
  });

  it('contains aIndex attribute', () => {
    expect(vertexShader).toContain('attribute float aIndex');
  });

  it('contains snoise function', () => {
    expect(vertexShader).toContain('float snoise(vec3 v)');
  });

  it('assigns gl_PointSize with clamp', () => {
    expect(vertexShader).toContain('gl_PointSize');
    expect(vertexShader).toContain('clamp(');
  });

  it('assigns gl_Position', () => {
    expect(vertexShader).toContain('gl_Position');
  });

  it('computes torus target from aIndex', () => {
    expect(vertexShader).toContain('aIndex');
    expect(vertexShader).toContain('MAJOR_RADIUS');
    expect(vertexShader).toContain('MINOR_RADIUS');
  });

  it('mixes entropy and torus positions', () => {
    expect(vertexShader).toContain('mix(entropyPos, torusPos');
  });
});
