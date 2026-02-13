import type { ExtractionPlan } from '../messaging/contracts.ts';

export interface PlanGeneratorDeps {
  llmCall: (prompt: string) => Promise<string>;
  cacheGet: (domain: string) => Promise<ExtractionPlan | undefined>;
  cachePut: (domain: string, plan: ExtractionPlan) => Promise<void>;
}

export class ExtractionPlanGenerator {
  constructor(private readonly deps: PlanGeneratorDeps) {}

  async generate(domain: string, html: string): Promise<ExtractionPlan> {
    const cached = await this.deps.cacheGet(domain);
    if (cached) return cached;

    const prompt = buildPrompt(domain, html);
    const raw = await this.deps.llmCall(prompt);
    const parsed = parseResponse(raw);
    validatePlan(parsed);

    await this.deps.cachePut(domain, parsed);
    return parsed;
  }
}

function buildPrompt(domain: string, html: string): string {
  const truncatedHtml = html.length > 5000 ? html.slice(0, 5000) : html;
  return [
    'Generate a JSON extraction plan for the following domain and HTML structure.',
    `Domain: ${domain}`,
    'The plan must have this exact schema:',
    '{ "version": 1, "domain": string, "selectors": Record<string, string>,',
    '  "transforms": Array<{ field: string, op: string }>,',
    '  "contentSelector": string, "stripSelectors": string[] }',
    'Valid ops: "extractNumber", "extractText", "trim"',
    'Respond with ONLY the JSON, no markdown fences or explanation.',
    '',
    'HTML:',
    truncatedHtml,
  ].join('\n');
}

function parseResponse(raw: string): ExtractionPlan {
  const trimmed = raw.trim().replace(/^```json?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(trimmed) as ExtractionPlan;
}

function validatePlan(plan: unknown): asserts plan is ExtractionPlan {
  if (!plan || typeof plan !== 'object') {
    throw new Error('Invalid extraction plan: not an object');
  }

  const p = plan as Record<string, unknown>;
  const requiredFields = ['version', 'domain', 'selectors', 'transforms', 'contentSelector', 'stripSelectors'];

  for (const field of requiredFields) {
    if (!(field in p)) {
      throw new Error(`Invalid extraction plan: missing field "${field}"`);
    }
  }

  if (typeof p.version !== 'number' || typeof p.domain !== 'string') {
    throw new Error('Invalid extraction plan: wrong field types');
  }

  if (!Array.isArray(p.transforms) || !Array.isArray(p.stripSelectors)) {
    throw new Error('Invalid extraction plan: transforms and stripSelectors must be arrays');
  }
}
