import { scoreTopics } from './score-topics.ts';
import { OpenAiCompatibleClient } from '../../infra/llm/client.ts';
import {
  clearVectorEntries,
  deleteVectorEntry,
  getAllVectorEntries,
  getFeatureToggles,
  getFeedbackScores,
  getLlmConfig,
  getRecommendationCheckpoint,
  getScorerCheckpoint,
  getTrendingContent,
  getWhitelistedDomains,
  putVectorEntry,
  queryRecentHistory,
  setRecommendationCheckpoint,
  setScorerCheckpoint,
} from '../../infra/storage/state-store.ts';
import { createLocalEmbedder } from '../../infra/embedding/local-embedder.ts';
import { createVectorStore } from '../../infra/vector-store/vector-store.ts';
import { CandidateGenerator } from '../../infra/recommendation/candidate-gen.ts';
import { RecommendationFilter } from '../../infra/recommendation/filter.ts';
import { RecommendationPipeline } from '../../infra/recommendation/pipeline.ts';
import { RecommendationScorer } from '../../infra/recommendation/scorer.ts';
import { initializeOffscreenWiring } from '../../infra/offscreen/offscreen-wiring.ts';

const embedder = createLocalEmbedder({
  loadModel: async () => {
    const { pipeline } = await import('@xenova/transformers');
    const model = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
    return (texts: string[], options?: { pooling: string; normalize: boolean }) =>
      model(texts, options ?? { pooling: 'mean', normalize: true });
  },
});

const vectorStore = createVectorStore({
  loadAll: async () => {
    const records = await getAllVectorEntries();
    return records.map((r) => ({
      id: r.id,
      embedding: r.embedding,
      metadata: r.metadata,
    }));
  },
  save: async (entry) => {
    await putVectorEntry({
      id: entry.id,
      embedding: entry.embedding,
      metadata: entry.metadata,
    });
  },
  remove: deleteVectorEntry,
  clearAll: clearVectorEntries,
});

async function scorePageTopics(topics: string[]): Promise<number> {
  return scoreTopics(topics, {
    embed: (texts) => embedder.embed(texts),
    score: (embedding) => vectorStore.score(embedding),
  });
}

void initializeOffscreenWiring({
  getLlmConfig,
  createCompletionClient: (config) => new OpenAiCompatibleClient(config),
  runRecommendations: async (_context) => {
    const toggles = await getFeatureToggles();
    if (!toggles['discovery-feed']) {
      return [];
    }

    const candidateGen = new CandidateGenerator({
      getRecentHistory: () => queryRecentHistory(7),
      scoreTopics: scorePageTopics,
      getTrendingContent,
    });

    const scorer = new RecommendationScorer({
      scoreTopics: scorePageTopics,
      checkpoint: async (batchIndex, scored, version) => {
        await setScorerCheckpoint({ batchIndex, scored, version });
      },
      getCheckpoint: async () => getScorerCheckpoint(),
    });

    const filter = new RecommendationFilter({
      getWhitelistedDomains,
      getFeedbackScores,
    });

    const pipeline = new RecommendationPipeline({
      candidateGen,
      scorer,
      filter,
      saveCheckpoint: async (stage, data) => {
        await setRecommendationCheckpoint({ stage, data });
      },
      loadCheckpoint: async () => getRecommendationCheckpoint(),
    });

    const scored = await pipeline.run();
    return scored.map((candidate) => ({
      url: candidate.url,
      title: candidate.title,
      summary: '',
      score: candidate.totalScore,
      source: candidate.source,
    }));
  },
  onRuntimeMessage: (handler) => {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      void handler(message)
        .then((response) => {
          sendResponse(response);
        })
        .catch((error: unknown) => {
          const messageText = error instanceof Error ? error.message : 'Unknown offscreen error';
          sendResponse({ error: messageText });
        });

      return true;
    });
  },
});
