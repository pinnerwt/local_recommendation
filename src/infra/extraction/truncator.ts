import { encode } from 'gpt-tokenizer';

export interface TruncateOptions {
  maxTokens?: number;
}

const DEFAULT_MAX_TOKENS = 4000;
const TRUNCATED_MARKER = '\n\n[truncated]';

export function semanticTruncate(markdown: string, options?: TruncateOptions): string {
  const maxTokens = options?.maxTokens ?? DEFAULT_MAX_TOKENS;

  if (countTokens(markdown) <= maxTokens) {
    return markdown;
  }

  const blocks = splitBlocks(markdown);
  const prioritized = prioritizeBlocks(blocks);
  return assembleWithinBudget(prioritized, maxTokens);
}

function countTokens(text: string): number {
  return encode(text).length;
}

interface Block {
  text: string;
  priority: number;
}

function splitBlocks(markdown: string): string[] {
  return markdown.split(/\n{2,}/);
}

function prioritizeBlocks(blocks: string[]): Block[] {
  const result: Block[] = [];
  let lastWasHeading = false;

  for (const block of blocks) {
    const isHeading = block.startsWith('#');
    const isFirstAfterHeading = lastWasHeading && !isHeading;
    const priority = isHeading ? 0 : isFirstAfterHeading ? 1 : 2;

    result.push({ text: block, priority });
    lastWasHeading = isHeading;
  }

  return result;
}

function assembleWithinBudget(blocks: Block[], maxTokens: number): string {
  const markerTokens = countTokens(TRUNCATED_MARKER);
  const budget = maxTokens - markerTokens;

  const highPriority = blocks.filter((b) => b.priority <= 1);
  const lowPriority = blocks.filter((b) => b.priority > 1);

  const included: string[] = [];
  let usedTokens = 0;

  for (const block of highPriority) {
    const blockTokens = countTokens(block.text);
    if (usedTokens + blockTokens > budget) break;
    included.push(block.text);
    usedTokens += blockTokens;
  }

  for (const block of lowPriority) {
    const blockTokens = countTokens(block.text);
    if (usedTokens + blockTokens > budget) break;
    included.push(block.text);
    usedTokens += blockTokens;
  }

  const allIncluded = included.length === blocks.length;
  const assembled = included.join('\n\n');
  return allIncluded ? assembled : assembled + TRUNCATED_MARKER;
}
