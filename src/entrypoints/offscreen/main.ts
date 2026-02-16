import { OpenAiCompatibleClient } from '../../infra/llm/client.ts';
import {
  getFeatureToggles,
  getFeedbackScores,
  getLlmConfig,
  getRecommendationCheckpoint,
  queryRecentHistory,
  getScorerCheckpoint,
  getTrendingContent,
  getUserEmbedding,
  getWhitelistedDomains,
  setRecommendationCheckpoint,
  setScorerCheckpoint,
} from '../../infra/storage/state-store.ts';
import { CandidateGenerator } from '../../infra/recommendation/candidate-gen.ts';
import { RecommendationFilter } from '../../infra/recommendation/filter.ts';
import { RecommendationPipeline } from '../../infra/recommendation/pipeline.ts';
import { RecommendationScorer } from '../../infra/recommendation/scorer.ts';
import { initializeOffscreenWiring } from '../../infra/offscreen/offscreen-wiring.ts';

void initializeOffscreenWiring({
  getLlmConfig,
  createCompletionClient: (config) => new OpenAiCompatibleClient(config),
  runRecommendations: async (context) => {
    const toggles = await getFeatureToggles();
    if (!toggles['discovery-feed']) {
      return [];
    }

    const fallbackEmbedding = Object.fromEntries(context.topics.map((topic) => [topic, 1]));

    const candidateGen = new CandidateGenerator({
      getRecentHistory: () => queryRecentHistory(7),
      getUserEmbedding,
      getTrendingContent,
    });

    const scorer = new RecommendationScorer({
      getUserEmbedding: async () => {
        const stored = await getUserEmbedding();
        return stored ?? fallbackEmbedding;
      },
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
