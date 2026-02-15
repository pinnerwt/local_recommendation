import { createLogger } from '../../infra/logging/logger.ts';
import { OpenAiCompatibleClient } from '../../infra/llm/client.ts';
import {
  getFeatureToggles,
  getFeedbackScores,
  getLlmConfig,
  getRecommendationCheckpoint,
  getRecentHistory,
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

const log = createLogger('infra:offscreen');

void initializeOffscreenWiring({
  getLlmConfig,
  createCompletionClient: (config) => new OpenAiCompatibleClient(config),
  runRecommendations: async (context) => {
    const toggles = await getFeatureToggles();
    if (!toggles['discovery-feed']) {
      return [];
    }

    const config = await getLlmConfig();
    const client = new OpenAiCompatibleClient(config);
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
      batchLlmScore: async (candidates) => {
        const scores: number[] = [];
        for (const candidate of candidates) {
          const prompt = [
            'Score this candidate from 0.0 to 1.0 for the current browsing context.',
            `Context title: ${context.title}`,
            `Context topics: ${context.topics.join(', ')}`,
            `Candidate title: ${candidate.title}`,
            `Candidate topics: ${candidate.topics.join(', ')}`,
            'Respond with only a number.',
          ].join('\n');

          try {
            const response = await client.requestCompletion({
              featureId: 'discovery-feed',
              stream: false,
              messages: [{ role: 'user', content: prompt }],
            });
             const parsed = Number.parseFloat(response);
             scores.push(Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 0.5);
           } catch (e) {
             log.error('LLM scoring failed', e);
             scores.push(0.5);
           }
        }
        return scores;
      },
      checkpoint: async (batchIndex, scored) => {
        await setScorerCheckpoint({ batchIndex, scored });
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
