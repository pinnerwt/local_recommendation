import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import { encode } from 'gpt-tokenizer';
import type { CompletionRequest, LlmConfig } from '../messaging/contracts.ts';
import {
  OpenAiCompatibleClient,
  validateLlmConfig,
} from './client.ts';
import { TokenCounter } from './token-counter.ts';
import { PromptCache, hashMessages } from './prompt-cache.ts';

const BASE_CONFIG: LlmConfig = {
  url: 'https://api.openai.com/v1',
  apiKey: 'sk-test',
  model: 'gpt-4o-mini',
};

function createFetchImpl(
  handler: (input: string | URL | Request, init?: RequestInit) => Promise<Response>,
): typeof fetch {
  const wrapped: typeof fetch = ((input: string | URL | Request, init?: RequestInit) =>
    handler(input, init)) as typeof fetch;
  wrapped.preconnect = fetch.preconnect;
  return wrapped;
}

function createSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function createTimedSseResponse(chunks: Array<{ delayMs: number; data: string }>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      void (async () => {
        for (const chunk of chunks) {
          await new Promise((resolve) => setTimeout(resolve, chunk.delayMs));
          controller.enqueue(encoder.encode(chunk.data));
        }
        controller.close();
      })();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('validateLlmConfig', () => {
  it('accepts non-empty url, apiKey, and model', () => {
    expect(validateLlmConfig(BASE_CONFIG)).toBe(true);
  });

  it('rejects blank config fields', () => {
    expect(validateLlmConfig({ ...BASE_CONFIG, url: ' ' })).toBe(false);
    expect(validateLlmConfig({ ...BASE_CONFIG, apiKey: '' })).toBe(false);
    expect(validateLlmConfig({ ...BASE_CONFIG, model: ' ' })).toBe(false);
  });
});

describe('OpenAiCompatibleClient', () => {
  let request: CompletionRequest;

  beforeEach(() => {
    request = {
      messages: [{ role: 'user', content: 'Hello' }],
      featureId: 'web-summaries',
      stream: false,
    };
  });

  it('posts to /chat/completions with auth and model', async () => {
    const fetchMock = mock((input: string | URL | Request, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(init.body as string) : null;
      expect(String(input)).toBe('https://api.openai.com/v1/chat/completions');
      expect(init?.method).toBe('POST');
      expect(init?.headers).toEqual({
        Authorization: 'Bearer sk-test',
        'Content-Type': 'application/json',
      });
      expect(body).toEqual({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'Hello' }],
        stream: false,
      });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'Hi there' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    const client = new OpenAiCompatibleClient(BASE_CONFIG, {
      fetchImpl: createFetchImpl((input, init) => fetchMock(input, init)),
    });
    const response = await client.requestCompletion(request);

    expect(response).toBe('Hi there');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('streams SSE deltas and flushes trailing buffer on completion', async () => {
    const fetchMock = mock(() =>
      Promise.resolve(
        createSseResponse([
          'data: {"choices":[{"delta":{"content":"Hel"}}]}\n',
          'data: {"choices":[{"delta":{"content":"lo"}}]}\n',
          'data: [DONE]\n',
        ]),
      ),
    );

    const chunks: string[] = [];
    const done = mock(() => {});

    const client = new OpenAiCompatibleClient(BASE_CONFIG, {
      fetchImpl: createFetchImpl(() => fetchMock()),
      flushIntervalMs: 1_000,
    });

    const stream = client.streamCompletion(
      { ...request, stream: true },
      {
        onChunk: (chunk: string) => chunks.push(chunk),
        onDone: done,
      },
    );
    await stream.done;

    expect(chunks.join('')).toBe('Hello');
    expect(done).toHaveBeenCalledWith('Hello');
  });

  it('batches chunk forwarding by flush interval', async () => {
    const fetchMock = mock(() =>
      Promise.resolve(
        createTimedSseResponse([
          { delayMs: 0, data: 'data: {"choices":[{"delta":{"content":"A"}}]}\n' },
          { delayMs: 10, data: 'data: {"choices":[{"delta":{"content":"B"}}]}\n' },
          { delayMs: 60, data: 'data: {"choices":[{"delta":{"content":"C"}}]}\n' },
          { delayMs: 0, data: 'data: [DONE]\n' },
        ]),
      ),
    );

    const chunks: string[] = [];
    const client = new OpenAiCompatibleClient(BASE_CONFIG, {
      fetchImpl: createFetchImpl(() => fetchMock()),
      flushIntervalMs: 50,
    });

    const stream = client.streamCompletion(
      { ...request, stream: true },
      {
        onChunk: (chunk: string) => chunks.push(chunk),
      },
    );
    await stream.done;

    expect(chunks).toEqual(['AB', 'C']);
  });

  it('uses AbortController for stream cancellation', async () => {
    let capturedSignal: AbortSignal | undefined;

    const fetchMock = mock((_input: string | URL | Request, init?: RequestInit) => {
      capturedSignal = init?.signal ?? undefined;
      return Promise.resolve(createTimedSseResponse([{ delayMs: 100, data: 'data: [DONE]\n' }]));
    });

    const client = new OpenAiCompatibleClient(BASE_CONFIG, {
      fetchImpl: createFetchImpl((input, init) => fetchMock(input, init)),
      flushIntervalMs: 25,
    });

    const result = client.streamCompletion(
      { ...request, stream: true },
      {
        onChunk: () => {},
      },
    );

    result.cancel();
    await result.done;
    expect(capturedSignal?.aborted).toBe(true);
  });

  it('emits error with partial response and does not retry', async () => {
    const fetchMock = mock(() =>
      Promise.resolve(
        createSseResponse([
          'data: {"choices":[{"delta":{"content":"Hi"}}]}\n',
          'data: {invalid-json}\n',
        ]),
      ),
    );

    const onError = mock((_error: Error, _partial: string) => {});
    const chunks: string[] = [];

    const client = new OpenAiCompatibleClient(BASE_CONFIG, {
      fetchImpl: createFetchImpl(() => fetchMock()),
    });

    const stream = client.streamCompletion(
      { ...request, stream: true },
      {
        onChunk: (chunk: string) => chunks.push(chunk),
        onError,
      },
    );
    await stream.done;

    expect(chunks.join('')).toBe('Hi');
    expect(onError).toHaveBeenCalledTimes(1);
    const args = onError.mock.calls[0];
    expect(args?.[0]).toBeInstanceOf(Error);
    expect(args?.[1]).toBe('Hi');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('TokenCounter', () => {
  it('counts tokens with gpt-tokenizer encode()', () => {
    const counter = new TokenCounter();
    const text = 'Token counting test.';
    expect(counter.countTokens(text)).toBe(encode(text).length);
  });

  it('records per-feature token usage in memory', () => {
    const counter = new TokenCounter();

    const usageA = counter.recordUsage('web-summaries', 'input text', 'output text');
    const usageB = counter.recordUsage('system', 'sys prompt', 'assistant output');

    expect(usageA.featureId).toBe('web-summaries');
    expect(usageA.inputTokens).toBeGreaterThan(0);
    expect(usageA.outputTokens).toBeGreaterThan(0);
    expect(usageB.featureId).toBe('system');

    const allUsage = counter.getUsageRecords();
    expect(allUsage).toHaveLength(2);
    expect(allUsage[0]?.featureId).toBe('web-summaries');
    expect(allUsage[1]?.featureId).toBe('system');
  });

  it('filters token usage by feature', () => {
    const counter = new TokenCounter();

    counter.recordUsage('web-summaries', 'a', 'b');
    counter.recordUsage('browser-agent', 'c', 'd');

    expect(counter.getUsageByFeature('web-summaries')).toHaveLength(1);
    expect(counter.getUsageByFeature('browser-agent')).toHaveLength(1);
    expect(counter.getUsageByFeature('system')).toHaveLength(0);
  });
});

describe('PromptCache', () => {
  const messages: CompletionRequest['messages'] = [
    { role: 'system', content: 'You are helpful.' },
    { role: 'user', content: 'Summarize this page.' },
  ];

  it('creates stable hash for same messages', () => {
    expect(hashMessages(messages)).toBe(hashMessages(messages));
  });

  it('creates different hash for different messages', () => {
    const changed: CompletionRequest['messages'] = [
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'Summarize that page.' },
    ];
    expect(hashMessages(messages)).not.toBe(hashMessages(changed));
  });

  it('returns cached response before TTL expires', async () => {
    const cache = new PromptCache({ ttlMs: 200 });

    const first = await cache.getOrSet(messages, async () => 'first response');
    const second = await cache.getOrSet(messages, async () => 'new response');

    expect(first).toEqual({ response: 'first response', fromCache: false });
    expect(second).toEqual({ response: 'first response', fromCache: true });
  });

  it('expires cache entries after TTL', async () => {
    const cache = new PromptCache({ ttlMs: 10 });

    await cache.getOrSet(messages, async () => 'stale response');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const next = await cache.getOrSet(messages, async () => 'fresh response');

    expect(next).toEqual({ response: 'fresh response', fromCache: false });
  });

  it('supports explicit set/get returning fromCache metadata', () => {
    const cache = new PromptCache();
    cache.set(messages, 'cached value');

    const result = cache.get(messages);
    expect(result).toEqual({ response: 'cached value', fromCache: true });
  });
});
