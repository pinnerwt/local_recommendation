import type { DomainFilterMode } from '../../../infra/storage/settings.ts';

export interface DomainFilterDeps {
  loadDomains: () => Promise<string[]>;
  addDomain: (domain: string) => Promise<boolean>;
  removeDomain: (domain: string) => Promise<void>;
  getMode: () => Promise<DomainFilterMode>;
  setMode: (mode: DomainFilterMode) => Promise<void>;
}

const DOMAIN_PATTERN = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

export function isValidDomain(domain: string): boolean {
  const normalized = domain.trim();
  if (normalized.length === 0 || normalized.includes('://') || normalized.includes('/')) {
    return false;
  }

  return DOMAIN_PATTERN.test(normalized);
}

export function filterDomains(domains: string[], search: string): string[] {
  const term = search.trim().toLowerCase();
  if (!term) {
    return [...domains];
  }

  return domains.filter((domain) => domain.toLowerCase().includes(term));
}

export function createDomainFilterSection(deps: DomainFilterDeps) {
  let domains: string[] = [];

  const sorted = (input: string[]): string[] =>
    [...input].sort((left, right) => left.localeCompare(right));

  return {
    getDomains(): string[] {
      return [...domains];
    },

    async load(): Promise<string[]> {
      domains = sorted(await deps.loadDomains());
      return [...domains];
    },

    async add(domain: string): Promise<boolean> {
      const normalized = domain.trim().toLowerCase();
      const added = await deps.addDomain(normalized);
      if (added && !domains.includes(normalized)) {
        domains = sorted([...domains, normalized]);
      }
      return added;
    },

    async remove(domain: string): Promise<void> {
      const normalized = domain.trim().toLowerCase();
      await deps.removeDomain(normalized);
      domains = domains.filter((entry) => entry !== normalized);
    },

    async getMode(): Promise<DomainFilterMode> {
      return deps.getMode();
    },

    async setMode(mode: DomainFilterMode): Promise<void> {
      await deps.setMode(mode);
      domains = sorted(await deps.loadDomains());
    },
  };
}
