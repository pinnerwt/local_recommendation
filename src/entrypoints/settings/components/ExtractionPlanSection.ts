import { createLogger } from '../../../infra/logging/logger.ts';

export interface ExtractionPlanDeps {
  loadPlans: () => Promise<Array<{ domain: string; plan: object; createdAt: number }>>;
  savePlan: (domain: string, plan: object) => Promise<void>;
  deletePlan: (domain: string) => Promise<void>;
}

const log = createLogger('settings:section');

export interface ExtractionPlanEntry {
  domain: string;
  plan: object;
  createdAt: number;
}

interface PlanShape {
  version: number;
  domain: string;
  selectors: Record<string, unknown>;
  primaryLinkSelector?: string;
}

// primaryLinkSelector intentionally not required here — old cached plans without it are
// valid in settings but treated as stale by the content script bootstrap (triggers regen).
function hasRequiredFields(plan: unknown): plan is PlanShape {
  if (typeof plan !== 'object' || plan === null || Array.isArray(plan)) {
    return false;
  }

  const candidate = plan as Record<string, unknown>;
  return (
    typeof candidate.version === 'number' &&
    typeof candidate.domain === 'string' &&
    typeof candidate.selectors === 'object' &&
    candidate.selectors !== null &&
    !Array.isArray(candidate.selectors)
  );
}

export function validatePlanJson(json: string): { valid: boolean; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    log.error('extraction plan JSON parsing failed', e);
    return { valid: false, error: 'Malformed JSON' };
  }

  if (!hasRequiredFields(parsed)) {
    return { valid: false, error: 'Missing required fields: version, domain, selectors' };
  }

  return { valid: true };
}

export function createExtractionPlanSection(deps: ExtractionPlanDeps) {
  let plans: ExtractionPlanEntry[] = [];

  const sortByDomain = (input: ExtractionPlanEntry[]): ExtractionPlanEntry[] =>
    [...input].sort((left, right) => left.domain.localeCompare(right.domain));

  return {
    getPlans(): ExtractionPlanEntry[] {
      return [...plans];
    },

    async load(): Promise<ExtractionPlanEntry[]> {
      plans = sortByDomain(await deps.loadPlans());
      return [...plans];
    },

    async save(domain: string, plan: object): Promise<void> {
      await deps.savePlan(domain, plan);
      const next = plans.filter((entry) => entry.domain !== domain);
      plans = sortByDomain([...next, { domain, plan, createdAt: Date.now() }]);
    },

    async delete(domain: string): Promise<void> {
      await deps.deletePlan(domain);
      plans = plans.filter((entry) => entry.domain !== domain);
    },
  };
}
