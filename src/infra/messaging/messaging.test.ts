import { describe, it, expect } from 'bun:test';
import '../../test-utils/setup.ts';
import type {
  ProtocolMap,
  Settings,
  FeatureToggles,
  FeatureId,
  CompletionRequest,
  UserSignal,
  ExtractionPlan,
  LlmConfig,
  BrowsingContext,
  RecommendedPage,
  TokenUsage,
} from './contracts.ts';
import type { StreamMessage, StreamConnection, StreamPortHandler } from './rpc.ts';

describe('ProtocolMap type contracts', () => {
  it('Settings type has required LLM config fields', () => {
    const settings: Settings = {
      llm: { url: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4' },
      breathingLightColor: '#3b82f6',
      breathingLightEnabled: true,
      showYellowBadges: false,
    };
    expect(settings.llm.url).toBe('https://api.openai.com/v1');
    expect(settings.llm.apiKey).toBe('sk-test');
    expect(settings.llm.model).toBe('gpt-4');
  });

  it('FeatureToggles covers all 8 features', () => {
    const toggles: FeatureToggles = {
      'predictive-preload': true,
      'web-summaries': true,
      'auto-interactions': false,
      'content-filter': true,
      'discovery-feed': true,
      'temporal-routines': false,
      'intent-labeling': true,
      'browser-agent': false,
    };
    const keys = Object.keys(toggles) as FeatureId[];
    expect(keys).toHaveLength(8);
  });

  it('CompletionRequest has required message structure', () => {
    const req: CompletionRequest = {
      messages: [
        { role: 'system', content: 'You are a helpful assistant.' },
        { role: 'user', content: 'Hello' },
      ],
      featureId: 'web-summaries',
      stream: true,
    };
    expect(req.messages).toHaveLength(2);
    expect(req.featureId).toBe('web-summaries');
    expect(req.stream).toBe(true);
  });

  it('UserSignal captures browsing signals', () => {
    const signal: UserSignal = {
      type: 'dwell',
      url: 'https://example.com/article',
      domain: 'example.com',
      value: 45,
      timestamp: Date.now(),
    };
    expect(signal.type).toBe('dwell');
    expect(signal.value).toBe(45);
  });

  it('ExtractionPlan has declarative structure', () => {
    const plan: ExtractionPlan = {
      version: 1,
      domain: 'news.ycombinator.com',
      selectors: { title: '.titleline > a', score: '.score' },
      transforms: [{ field: 'score', op: 'extractNumber' }],
      contentSelector: '.comment-tree',
      stripSelectors: ['.reply-link'],
      primaryLinkSelector: '.titleline > a',
    };
    expect(plan.version).toBe(1);
    expect(plan.selectors['title']).toBe('.titleline > a');
    expect(plan.transforms).toHaveLength(1);
  });

  it('LlmConfig requires url, apiKey, and model', () => {
    const config: LlmConfig = {
      url: 'http://localhost:11434/v1',
      apiKey: 'ollama',
      model: 'llama3',
    };
    expect(config.url).toBeTruthy();
    expect(config.apiKey).toBeTruthy();
    expect(config.model).toBeTruthy();
  });

  it('BrowsingContext provides page metadata', () => {
    const ctx: BrowsingContext = {
      url: 'https://example.com',
      domain: 'example.com',
      title: 'Example',
      topics: ['tech', 'web'],
    };
    expect(ctx.topics).toHaveLength(2);
  });

  it('RecommendedPage has score and source', () => {
    const page: RecommendedPage = {
      url: 'https://example.com/article',
      title: 'Great Article',
      summary: 'A summary',
      score: 0.85,
      source: 'in-network',
    };
    expect(page.score).toBeGreaterThan(0);
    expect(page.source).toBe('in-network');
  });

  it('TokenUsage tracks per-feature consumption', () => {
    const usage: TokenUsage = {
      featureId: 'web-summaries',
      inputTokens: 1500,
      outputTokens: 300,
      timestamp: Date.now(),
    };
    expect(usage.inputTokens + usage.outputTokens).toBe(1800);
  });
});

describe('StreamMessage type', () => {
  it('chunk message carries data', () => {
    const msg: StreamMessage = { type: 'chunk', data: 'Hello' };
    expect(msg.type).toBe('chunk');
    expect(msg.data).toBe('Hello');
  });

  it('done message has no data', () => {
    const msg: StreamMessage = { type: 'done' };
    expect(msg.type).toBe('done');
    expect(msg.data).toBeUndefined();
  });

  it('error message carries error description', () => {
    const msg: StreamMessage = { type: 'error', data: 'Connection lost' };
    expect(msg.type).toBe('error');
    expect(msg.data).toBe('Connection lost');
  });
});

describe('StreamConnection interface', () => {
  it('defines all required stream methods', () => {
    const conn: StreamConnection = {
      send: () => {},
      onChunk: () => {},
      onDone: () => {},
      onError: () => {},
      disconnect: () => {},
    };
    expect(typeof conn.send).toBe('function');
    expect(typeof conn.onChunk).toBe('function');
    expect(typeof conn.onDone).toBe('function');
    expect(typeof conn.onError).toBe('function');
    expect(typeof conn.disconnect).toBe('function');
  });
});

describe('openBackgroundTab protocol entry', () => {
  it('ProtocolMap includes openBackgroundTab accepting { url: string }', () => {
    const typed: Parameters<ProtocolMap['openBackgroundTab']>[0] = { url: 'https://example.com' };
    expect(typed.url).toBe('https://example.com');
  });
});

describe('openSettings protocol entry', () => {
  it('ProtocolMap includes openSettings with no parameters', () => {
    type OpenSettingsReturn = ReturnType<ProtocolMap['openSettings']>;
    const _returnCheck: OpenSettingsReturn = undefined as unknown as void;
    expect(_returnCheck).toBeUndefined();
  });
});

describe('RPC exports', () => {
  it('re-exports sendMessage and onMessage from contracts', async () => {
    const rpc = await import('./rpc.ts');
    expect(typeof rpc.sendMessage).toBe('function');
    expect(typeof rpc.onMessage).toBe('function');
  });

  it('exports createStreamPort function', async () => {
    const rpc = await import('./rpc.ts');
    expect(typeof rpc.createStreamPort).toBe('function');
  });

  it('exports handleStreamPorts function', async () => {
    const rpc = await import('./rpc.ts');
    expect(typeof rpc.handleStreamPorts).toBe('function');
  });
});
