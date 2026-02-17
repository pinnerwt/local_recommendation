import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import type { BrowsingContext, CompletionRequest } from '../messaging/contracts.ts';
import {
  initializeOffscreenWiring,
  type OffscreenWiringDeps,
} from './offscreen-wiring.ts';

describe('offscreen wiring', () => {
  let deps: OffscreenWiringDeps;
  let messageListener: ((message: unknown) => Promise<unknown>) | undefined;

  beforeEach(() => {
    messageListener = undefined;

    deps = {
      getLlmConfig: mock(async () => ({
        url: 'https://api.example.com/v1',
        apiKey: 'sk-offscreen',
        model: 'gpt-offscreen',
      })),
      createCompletionClient: mock((_config) => ({
        requestCompletion: mock(async (_request: CompletionRequest) => 'offscreen completion'),
      })),
      runRecommendations: mock(async (_context: BrowsingContext) => [
        {
          url: 'https://focus.dev/routine',
          title: 'Routine',
          summary: 'Recommended for your routine',
          score: 0.81,
          source: 'in-network' as const,
        },
      ]),
      classifyTone: mock(async (_text: string) => ({ neutral: 1.0 })),
      onRuntimeMessage: (handler) => {
        messageListener = handler;
      },
    };
  });

  it('initializes LLM client with persisted config', async () => {
    await initializeOffscreenWiring(deps);

    expect(deps.getLlmConfig).toHaveBeenCalledTimes(1);
    expect(deps.createCompletionClient).toHaveBeenCalledWith({
      url: 'https://api.example.com/v1',
      apiKey: 'sk-offscreen',
      model: 'gpt-offscreen',
    });
  });

  it('processes completion request messages', async () => {
    await initializeOffscreenWiring(deps);
    expect(messageListener).toBeDefined();

    const payload: CompletionRequest = {
      featureId: 'web-summaries',
      stream: false,
      messages: [{ role: 'user', content: 'Summarize this tab' }],
    };

    const result = await messageListener!({
      type: 'offscreen:requestCompletion',
      data: payload,
    });

    expect(result).toEqual({ result: 'offscreen completion' });
  });

  it('classifies tone via offscreen worker', async () => {
    deps.classifyTone = mock(async (text: string) => ({ joy: 0.9, anger: 0.05 }));
    await initializeOffscreenWiring(deps);
    expect(messageListener).toBeDefined();

    const result = await messageListener!({
      type: 'offscreen:classifyTone',
      data: { text: 'This is wonderful!' },
    });

    expect(deps.classifyTone).toHaveBeenCalledWith('This is wonderful!');
    expect(result).toEqual({ result: { joy: 0.9, anger: 0.05 } });
  });

  it('executes recommendation pipeline requests', async () => {
    await initializeOffscreenWiring(deps);
    expect(messageListener).toBeDefined();

    const context: BrowsingContext = {
      url: 'https://focus.dev/start',
      domain: 'focus.dev',
      title: 'Focus',
      topics: ['deep-work'],
    };

    const result = await messageListener!({
      type: 'offscreen:getRecommendations',
      data: context,
    });

    expect(deps.runRecommendations).toHaveBeenCalledWith(context);
    expect(result).toEqual({
      result: [
        {
          url: 'https://focus.dev/routine',
          title: 'Routine',
          summary: 'Recommended for your routine',
          score: 0.81,
          source: 'in-network',
        },
      ],
    });
  });
});
