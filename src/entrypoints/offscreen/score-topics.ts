export interface ScoreTopicsDeps {
  embed: (texts: string[]) => Promise<number[][]>;
  score: (embedding: number[]) => Promise<number>;
}

export async function scoreTopics(
  topics: string[],
  deps: ScoreTopicsDeps,
): Promise<number> {
  if (topics.length === 0) return 0;
  const embeddings = await deps.embed(topics);
  let total = 0;
  for (const embedding of embeddings) {
    total += await deps.score(embedding);
  }
  return total / embeddings.length;
}
