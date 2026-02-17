import type {
  BrowsingContext,
  CompletionRequest,
  LlmConfig,
  RecommendedPage,
} from '../messaging/contracts.ts';
import { OpenAiCompatibleClient } from '../llm/client.ts';
import { getLlmConfig } from '../storage/state-store.ts';

type OffscreenMessage =
  | { type: 'offscreen:requestCompletion'; data: CompletionRequest }
  | { type: 'offscreen:getRecommendations'; data: BrowsingContext }
  | { type: 'offscreen:classifyTone'; data: { text: string } };

interface CompletionClient {
  requestCompletion(request: CompletionRequest): Promise<string>;
}

export interface OffscreenWiringDeps {
  getLlmConfig: () => Promise<LlmConfig>;
  createCompletionClient: (config: LlmConfig) => CompletionClient;
  runRecommendations: (context: BrowsingContext) => Promise<RecommendedPage[]>;
  classifyTone: (text: string) => Promise<Record<string, number>>;
  onRuntimeMessage: (handler: (message: unknown) => Promise<unknown>) => void;
}

export function createOffscreenWiringDeps(): OffscreenWiringDeps {
  return {
    getLlmConfig,
    createCompletionClient: (config) => new OpenAiCompatibleClient(config),
    runRecommendations: async () => [],
    classifyTone: async () => ({}),
    onRuntimeMessage: () => {},
  };
}

export async function initializeOffscreenWiring(
  deps: OffscreenWiringDeps = createOffscreenWiringDeps(),
): Promise<void> {
  const config = await deps.getLlmConfig();
  const client = deps.createCompletionClient(config);

  deps.onRuntimeMessage(async (message: unknown) => {
    const payload = message as OffscreenMessage;

    if (payload.type === 'offscreen:requestCompletion') {
      const result = await client.requestCompletion(payload.data);
      return { result };
    }

    if (payload.type === 'offscreen:getRecommendations') {
      const result = await deps.runRecommendations(payload.data);
      return { result };
    }

    if (payload.type === 'offscreen:classifyTone') {
      const result = await deps.classifyTone(payload.data.text);
      return { result };
    }

    return { result: null };
  });
}
