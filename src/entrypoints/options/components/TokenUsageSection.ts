export interface TokenUsageDeps {
  getUsage: (period: 'today' | 'week' | 'month' | 'all') => Promise<
    Array<{
      featureId: string;
      inputTokens: number;
      outputTokens: number;
    }>
  >;
}

export interface TokenUsageEntry {
  featureId: string;
  inputTokens: number;
  outputTokens: number;
}

export function aggregateUsage(entries: TokenUsageEntry[]): {
  totalInput: number;
  totalOutput: number;
  byFeature: Record<string, { input: number; output: number }>;
} {
  return entries.reduce(
    (acc, entry) => {
      acc.totalInput += entry.inputTokens;
      acc.totalOutput += entry.outputTokens;

      const existing = acc.byFeature[entry.featureId] ?? { input: 0, output: 0 };
      acc.byFeature[entry.featureId] = {
        input: existing.input + entry.inputTokens,
        output: existing.output + entry.outputTokens,
      };

      return acc;
    },
    {
      totalInput: 0,
      totalOutput: 0,
      byFeature: {},
    } as {
      totalInput: number;
      totalOutput: number;
      byFeature: Record<string, { input: number; output: number }>;
    },
  );
}

export function createTokenUsageSection(deps: TokenUsageDeps) {
  let entries: TokenUsageEntry[] = [];

  return {
    getEntries(): TokenUsageEntry[] {
      return [...entries];
    },

    async load(period: 'today' | 'week' | 'month' | 'all') {
      entries = await deps.getUsage(period);
      return {
        entries: [...entries],
        summary: aggregateUsage(entries),
      };
    },
  };
}
