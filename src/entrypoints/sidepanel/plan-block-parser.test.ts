import { describe, it, expect } from 'bun:test';
import { parseExtractionPlanBlocks } from './plan-block-parser.ts';

describe('parseExtractionPlanBlocks', () => {
  it('returns empty array when no blocks present', () => {
    const result = parseExtractionPlanBlocks('Hello, this is a normal message.');
    expect(result).toEqual([]);
  });

  it('returns empty array for empty string', () => {
    expect(parseExtractionPlanBlocks('')).toEqual([]);
  });

  it('finds a single extraction-plan block with valid JSON', () => {
    const content = 'Here is your plan:\n```extraction-plan\n{"selectors":{"title":"h1"}}\n```\nDone!';
    const result = parseExtractionPlanBlocks(content);
    expect(result).toHaveLength(1);
    const block = result[0];
    expect(block).toBeDefined();
    expect(block?.parsed).toEqual({ selectors: { title: 'h1' } });
    expect(block?.json).toBe('{"selectors":{"title":"h1"}}');
    expect(block?.startIndex).toBe(content.indexOf('```extraction-plan'));
    expect(block?.endIndex).toBe(content.indexOf('```\nDone!') + 3);
  });

  it('finds multiple blocks in one message', () => {
    const content = [
      'Block one:',
      '```extraction-plan',
      '{"version":1}',
      '```',
      'And block two:',
      '```extraction-plan',
      '{"version":2}',
      '```',
    ].join('\n');

    const result = parseExtractionPlanBlocks(content);
    expect(result).toHaveLength(2);
    expect(result[0]?.parsed).toEqual({ version: 1 });
    expect(result[1]?.parsed).toEqual({ version: 2 });
  });

  it('returns null parsed for invalid JSON', () => {
    const content = '```extraction-plan\n{not valid json}\n```';
    const result = parseExtractionPlanBlocks(content);
    expect(result).toHaveLength(1);
    expect(result[0]?.parsed).toBeNull();
    expect(result[0]?.json).toBe('{not valid json}');
  });

  it('handles blocks with surrounding text', () => {
    const content = 'Prefix text here.\n```extraction-plan\n{"a":1}\n```\nSuffix text here.';
    const result = parseExtractionPlanBlocks(content);
    expect(result).toHaveLength(1);
    expect(result[0]?.parsed).toEqual({ a: 1 });
    expect(result[0]?.startIndex).toBeGreaterThan(0);
    expect(result[0]?.endIndex).toBeLessThan(content.length);
  });

  it('ignores non-extraction-plan fenced blocks', () => {
    const content = '```json\n{"key":"val"}\n```\n```extraction-plan\n{"real":true}\n```';
    const result = parseExtractionPlanBlocks(content);
    expect(result).toHaveLength(1);
    expect(result[0]?.parsed).toEqual({ real: true });
  });

  it('handles multiline JSON inside block', () => {
    const json = JSON.stringify({ selectors: { title: 'h1', body: '.content' }, version: 3 }, null, 2);
    const content = `\`\`\`extraction-plan\n${json}\n\`\`\``;
    const result = parseExtractionPlanBlocks(content);
    expect(result).toHaveLength(1);
    expect(result[0]?.parsed).toEqual({ selectors: { title: 'h1', body: '.content' }, version: 3 });
  });

  it('trims whitespace inside block before parsing', () => {
    const content = '```extraction-plan\n  {"trimmed":true}  \n```';
    const result = parseExtractionPlanBlocks(content);
    expect(result).toHaveLength(1);
    expect(result[0]?.parsed).toEqual({ trimmed: true });
  });
});
