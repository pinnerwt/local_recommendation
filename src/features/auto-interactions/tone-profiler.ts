export interface ToneProfile {
  formality: 'formal' | 'casual' | 'mixed';
  verbosity: 'concise' | 'detailed' | 'mixed';
  sentiment: 'positive' | 'neutral' | 'critical';
  commonPhrases: string[];
}

export interface ToneProfilerDeps {
  llmAnalyzeTone: (texts: string[]) => Promise<ToneProfile>;
  loadProfile: () => Promise<ToneProfile | undefined>;
  saveProfile: (profile: ToneProfile) => Promise<void>;
}

const DEFAULT_PROFILE: ToneProfile = {
  formality: 'mixed',
  verbosity: 'mixed',
  sentiment: 'neutral',
  commonPhrases: [],
};

export class ToneProfiler {
  constructor(private readonly deps: ToneProfilerDeps) {}

  async refresh(collectedTexts: string[]): Promise<ToneProfile> {
    const existing = await this.deps.loadProfile();

    if (collectedTexts.length === 0) {
      return existing ?? DEFAULT_PROFILE;
    }

    const analysis = await this.deps.llmAnalyzeTone(collectedTexts);
    const nextProfile = mergeProfiles(existing, analysis);
    await this.deps.saveProfile(nextProfile);
    return nextProfile;
  }
}

function mergeProfiles(
  existing: ToneProfile | undefined,
  incoming: ToneProfile,
): ToneProfile {
  if (!existing) {
    return {
      ...incoming,
      commonPhrases: [...incoming.commonPhrases],
    };
  }

  const mergedPhrases = new Set<string>([
    ...existing.commonPhrases,
    ...incoming.commonPhrases,
  ]);

  return {
    formality: incoming.formality,
    verbosity: incoming.verbosity,
    sentiment: incoming.sentiment,
    commonPhrases: [...mergedPhrases],
  };
}
