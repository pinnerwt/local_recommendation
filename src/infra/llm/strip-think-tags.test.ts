import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import { stripThinkTags } from './strip-think-tags.ts';

describe('stripThinkTags', () => {
  it('strips complete <think> blocks', () => {
    const input = '<think>reasoning</think>The answer is 42';
    const expected = 'The answer is 42';
    expect(stripThinkTags(input)).toBe(expected);
  });

  it('strips multiline think blocks', () => {
    const input = '<think>\nstep 1\nstep 2\n</think>Result';
    const expected = 'Result';
    expect(stripThinkTags(input)).toBe(expected);
  });

  it('strips multiple think blocks', () => {
    const input = '<think>a</think>Hello<think>b</think> world';
    const expected = 'Hello world';
    expect(stripThinkTags(input)).toBe(expected);
  });

  it('strips unclosed trailing think (streaming case)', () => {
    const input = 'Visible text<think>still thinking...';
    const expected = 'Visible text';
    expect(stripThinkTags(input)).toBe(expected);
  });

  it('passes through text with no think tags', () => {
    const input = 'Normal response';
    const expected = 'Normal response';
    expect(stripThinkTags(input)).toBe(expected);
  });

  it('returns empty string when only think tags present', () => {
    const input = '<think>only thinking</think>';
    const expected = '';
    expect(stripThinkTags(input)).toBe(expected);
  });

  it('strips think tags with attributes', () => {
    const input = '<think type="reasoning">inner</think>Output';
    const expected = 'Output';
    expect(stripThinkTags(input)).toBe(expected);
  });

  it('handles case insensitivity', () => {
    const input = '<Think>stuff</Think>Result';
    const expected = 'Result';
    expect(stripThinkTags(input)).toBe(expected);
  });
});
