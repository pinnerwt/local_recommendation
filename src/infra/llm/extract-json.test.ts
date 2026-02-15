import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import { extractJsonFromLlm } from './extract-json.ts';

describe('extractJsonFromLlm', () => {
  it('passes through clean JSON array unchanged', () => {
    const input = '[{"url":"https://example.com","confidence":0.9}]';
    expect(extractJsonFromLlm(input)).toBe(input);
  });

  it('passes through clean JSON object unchanged', () => {
    const input = '{"summary":"A short summary","keywords":["a","b"]}';
    expect(extractJsonFromLlm(input)).toBe(input);
  });

  it('extracts JSON from ```json fenced block', () => {
    const input = '```json\n[{"url":"https://example.com"}]\n```';
    expect(extractJsonFromLlm(input)).toBe('[{"url":"https://example.com"}]');
  });

  it('extracts JSON from ```JSON fenced block (uppercase)', () => {
    const input = '```JSON\n{"key":"value"}\n```';
    expect(extractJsonFromLlm(input)).toBe('{"key":"value"}');
  });

  it('extracts JSON from bare ``` fenced block (no language tag)', () => {
    const input = '```\n[1,2,3]\n```';
    expect(extractJsonFromLlm(input)).toBe('[1,2,3]');
  });

  it('discards prose before the code fence', () => {
    const input = 'Here is the result:\n```json\n{"answer":42}\n```';
    expect(extractJsonFromLlm(input)).toBe('{"answer":42}');
  });

  it('discards prose after the code fence', () => {
    const input = '```json\n{"answer":42}\n```\nLet me know if you need anything else.';
    expect(extractJsonFromLlm(input)).toBe('{"answer":42}');
  });

  it('discards prose before and after the code fence', () => {
    const input = 'Sure! Here you go:\n```json\n[1,2,3]\n```\nHope this helps!';
    expect(extractJsonFromLlm(input)).toBe('[1,2,3]');
  });

  it('returns empty string for empty input', () => {
    expect(extractJsonFromLlm('')).toBe('');
  });

  it('returns empty string for whitespace-only input', () => {
    expect(extractJsonFromLlm('   \n\t  ')).toBe('');
  });

  it('trims whitespace from clean JSON input', () => {
    const input = '  \n{"key":"value"}\n  ';
    expect(extractJsonFromLlm(input)).toBe('{"key":"value"}');
  });

  it('handles multiline JSON inside fences', () => {
    const input = '```json\n{\n  "title": "Test",\n  "items": [\n    1,\n    2\n  ]\n}\n```';
    expect(extractJsonFromLlm(input)).toBe('{\n  "title": "Test",\n  "items": [\n    1,\n    2\n  ]\n}');
  });

  it('extracts only the first code block if multiple exist', () => {
    const input = '```json\n[1]\n```\nSome text\n```json\n[2]\n```';
    expect(extractJsonFromLlm(input)).toBe('[1]');
  });
});
