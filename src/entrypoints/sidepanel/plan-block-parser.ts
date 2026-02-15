export interface PlanBlock {
  json: string;
  parsed: Record<string, unknown> | null;
  startIndex: number;
  endIndex: number;
}

const PLAN_BLOCK_RE = /```extraction-plan\n([\s\S]*?)```/g;

export function parseExtractionPlanBlocks(content: string): PlanBlock[] {
  const blocks: PlanBlock[] = [];
  let match: RegExpExecArray | null;

  while ((match = PLAN_BLOCK_RE.exec(content)) !== null) {
    const raw = (match[1] ?? '').trim();
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    blocks.push({
      json: raw,
      parsed,
      startIndex: match.index,
      endIndex: match.index + match[0].length,
    });
  }

  PLAN_BLOCK_RE.lastIndex = 0;
  return blocks;
}
