import type { TopicPreferenceRecord } from '../memory/stores.ts';

export interface TopicPreferenceStoreDeps {
  embed: (texts: string[]) => Promise<number[][]>;
  loadAll: () => Promise<TopicPreferenceRecord[]>;
  save: (record: TopicPreferenceRecord) => Promise<void>;
  remove: (topic: string) => Promise<void>;
}

export interface TopicPreferenceStore {
  insert(topic: string, weight: number): Promise<void>;
  adjustWeight(topic: string, delta: number): Promise<void>;
  score(topics: string[]): Promise<number>;
  getPreferenceProfile(): Promise<Record<string, number>>;
  invalidateOnModelChange(currentModelId: string): Promise<void>;
}

const MODEL_ID = 'all-MiniLM-L6-v2';
const DEDUP_THRESHOLD = 0.95;
const TOP_K = 3;
const ALPHA_CHANGE = 0.13;
const ALPHA_REINFORCE = 0.048;

export function denseCosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i]! * b[i]!;
  return dot;
}

export function createTopicPreferenceStore(
  deps: TopicPreferenceStoreDeps,
): TopicPreferenceStore {
  async function insert(topic: string, weight: number): Promise<void> {
    const [embedding] = await deps.embed([topic]);
    const all = await deps.loadAll();

    let bestSim = -Infinity;
    let bestRecord: TopicPreferenceRecord | null = null;

    for (const record of all) {
      if (record.embedding.length === 0) continue;
      const sim = denseCosineSimilarity(embedding!, record.embedding);
      if (sim > bestSim) {
        bestSim = sim;
        bestRecord = record;
      }
    }

    if (bestRecord && bestSim > DEDUP_THRESHOLD) {
      const isOpposing = (weight > 0 && bestRecord.weight < 0) || (weight < 0 && bestRecord.weight > 0);
      const alpha = isOpposing ? ALPHA_CHANGE : ALPHA_REINFORCE;
      const mergedWeight = alpha * weight + (1 - alpha) * bestRecord.weight;
      await deps.save({
        ...bestRecord,
        weight: mergedWeight,
        updatedAt: Date.now(),
      });
    } else {
      await deps.save({
        topic,
        weight,
        embedding: embedding!,
        modelId: MODEL_ID,
        updatedAt: Date.now(),
      });
    }
  }

  async function adjustWeight(topic: string, delta: number): Promise<void> {
    const all = await deps.loadAll();
    const existing = all.find((r) => r.topic === topic);

    if (existing) {
      const isOpposing = (delta > 0 && existing.weight < 0) || (delta < 0 && existing.weight > 0);
      const alpha = isOpposing ? ALPHA_CHANGE : ALPHA_REINFORCE;
      const newWeight = alpha * delta + (1 - alpha) * existing.weight;
      await deps.save({
        ...existing,
        weight: newWeight,
        updatedAt: Date.now(),
      });
    } else {
      await insert(topic, delta);
    }
  }

  async function score(topics: string[]): Promise<number> {
    if (topics.length === 0) return 0;

    const all = await deps.loadAll();
    if (all.length === 0) return 0;

    let total = 0;

    for (const topic of topics) {
      const exact = all.find((r) => r.topic === topic);
      if (exact) {
        total += exact.weight;
        continue;
      }

      const [embedding] = await deps.embed([topic]);
      const similarities: Array<{ sim: number; weight: number }> = [];

      for (const record of all) {
        if (record.embedding.length === 0) continue;
        const sim = denseCosineSimilarity(embedding!, record.embedding);
        similarities.push({ sim, weight: record.weight });
      }

      similarities.sort((a, b) => b.sim - a.sim);
      const topK = similarities.slice(0, TOP_K);

      if (topK.length > 0) {
        let weightedSum = 0;
        for (const entry of topK) weightedSum += entry.sim * entry.weight;
        total += weightedSum / topK.length;
      }
    }

    return total;
  }

  async function getPreferenceProfile(): Promise<Record<string, number>> {
    const all = await deps.loadAll();
    const profile: Record<string, number> = {};
    for (const record of all) profile[record.topic] = record.weight;
    return profile;
  }

  async function invalidateOnModelChange(
    currentModelId: string,
  ): Promise<void> {
    const all = await deps.loadAll();
    for (const record of all) {
      if (record.modelId !== currentModelId) {
        await deps.remove(record.topic);
      }
    }
  }

  return { insert, adjustWeight, score, getPreferenceProfile, invalidateOnModelChange };
}
