import type { ToneProfile, EmotionScores } from '../../infra/tone/types.ts';
import { DEFAULT_TONE_PROFILE } from '../../infra/tone/types.ts';

export type { ToneProfile };

export interface ToneProfilerDeps {
  classifyTone: (text: string) => Promise<EmotionScores>;
  buildProfile: (emotions: EmotionScores, text: string) => ToneProfile;
  loadProfile: () => Promise<ToneProfile | undefined>;
  saveProfile: (profile: ToneProfile) => Promise<void>;
}

export class ToneProfiler {
  constructor(private readonly deps: ToneProfilerDeps) {}

  async refresh(collectedTexts: string[]): Promise<ToneProfile> {
    const existing = await this.deps.loadProfile();

    if (collectedTexts.length === 0) {
      return existing ?? DEFAULT_TONE_PROFILE;
    }

    const emotionResults = await Promise.all(
      collectedTexts.map((text) => this.deps.classifyTone(text)),
    );
    const averaged = averageEmotions(emotionResults);
    const concatenated = collectedTexts.join(' ');
    const incoming = this.deps.buildProfile(averaged, concatenated);
    const nextProfile = mergeProfiles(existing, incoming);
    await this.deps.saveProfile(nextProfile);
    return nextProfile;
  }
}

function averageEmotions(results: EmotionScores[]): EmotionScores {
  if (results.length === 0) return {};
  const allKeys = new Set<string>();
  for (const r of results) {
    for (const k of Object.keys(r)) allKeys.add(k);
  }
  const averaged: EmotionScores = {};
  for (const key of allKeys) {
    let sum = 0;
    for (const r of results) sum += r[key] ?? 0;
    averaged[key] = sum / results.length;
  }
  return averaged;
}

function mergeProfiles(
  existing: ToneProfile | undefined,
  incoming: ToneProfile,
): ToneProfile {
  if (!existing) return incoming;

  const allKeys = new Set<string>([
    ...Object.keys(existing.emotions),
    ...Object.keys(incoming.emotions),
  ]);
  const merged: EmotionScores = {};
  for (const key of allKeys) {
    merged[key] = ((existing.emotions[key] ?? 0) + (incoming.emotions[key] ?? 0)) / 2;
  }

  return {
    formality: (existing.formality + incoming.formality) / 2,
    sentiment: (existing.sentiment + incoming.sentiment) / 2,
    verbosity: (existing.verbosity + incoming.verbosity) / 2,
    emotions: merged,
    dominantEmotions: incoming.dominantEmotions,
  };
}
