import type { CompletionRequest, LlmConfig } from '../messaging/contracts.ts';

export interface StreamCallbacks {
  onChunk?: (chunk: string) => void;
  onDone?: (fullResponse: string) => void;
  onError?: (error: Error, partialResponse: string) => void;
}

export interface StreamSession {
  cancel: () => void;
  done: Promise<void>;
}

interface OpenAiClientOptions {
  fetchImpl?: FetchLike;
  flushIntervalMs?: number;
}

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

interface StreamDeltaChunk {
  choices?: Array<{
    delta?: {
      content?: string;
    };
  }>;
}

interface CompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

const DEFAULT_FLUSH_INTERVAL_MS = 100;

export function validateLlmConfig(config: LlmConfig): boolean {
  return [config.url, config.apiKey, config.model].every(
    (value) => typeof value === 'string' && value.trim().length > 0,
  );
}

export class OpenAiCompatibleClient {
  private readonly fetchImpl: FetchLike;
  private readonly flushIntervalMs: number;

  constructor(
    private readonly config: LlmConfig,
    options: OpenAiClientOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.flushIntervalMs = options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS;
  }

  async requestCompletion(request: CompletionRequest): Promise<string> {
    this.ensureValidConfig();

    const response = await this.fetchImpl(this.getCompletionsUrl(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: request.messages,
        stream: false,
        ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM request failed with status ${response.status}`);
    }

    const data = (await response.json()) as CompletionResponse;
    return data.choices?.[0]?.message?.content ?? '';
  }

  streamCompletion(
    request: CompletionRequest,
    callbacks: StreamCallbacks = {},
  ): StreamSession {
    this.ensureValidConfig();
    const controller = new AbortController();

    const done = this.runStream(request, callbacks, controller.signal).catch(
      (error: unknown) => {
        if (this.isAbortError(error)) {
          return;
        }
        const err = error instanceof Error ? error : new Error('Stream failed');
        callbacks.onError?.(err, '');
      },
    );

    return {
      cancel: () => controller.abort(),
      done,
    };
  }

  private async runStream(
    request: CompletionRequest,
    callbacks: StreamCallbacks,
    signal: AbortSignal,
  ): Promise<void> {
    let fullResponse = '';
    let chunkBuffer = '';
    let lineBuffer = '';
    let flushTimer: ReturnType<typeof setInterval> | undefined;

    const flush = (): void => {
      if (chunkBuffer.length === 0) return;
      callbacks.onChunk?.(chunkBuffer);
      chunkBuffer = '';
    };

    try {
      flushTimer = setInterval(flush, this.flushIntervalMs);

      const response = await this.fetchImpl(this.getCompletionsUrl(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: request.messages,
          stream: true,
          ...(request.maxTokens !== undefined
            ? { max_tokens: request.maxTokens }
            : {}),
        }),
        signal,
      });

      if (!response.ok) {
        throw new Error(`LLM stream failed with status ${response.status}`);
      }

      if (!response.body) {
        throw new Error('LLM stream response has no body');
      }

      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      let shouldStop = false;

      while (!shouldStop) {
        const { value, done } = await reader.read();
        if (done) break;

        lineBuffer += decoder.decode(value, { stream: true });
        const lines = lineBuffer.split('\n');
        lineBuffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;

          const payload = line.slice(5).trim();
          if (!payload) continue;
          if (payload === '[DONE]') {
            shouldStop = true;
            break;
          }

          const parsed = JSON.parse(payload) as StreamDeltaChunk;
          const delta = parsed.choices?.[0]?.delta?.content;
          if (!delta) continue;

          fullResponse += delta;
          chunkBuffer += delta;
        }
      }

      flush();
      callbacks.onDone?.(fullResponse);
    } catch (error: unknown) {
      flush();
      if (this.isAbortError(error)) {
        return;
      }
      const err = error instanceof Error ? error : new Error('Stream failed');
      callbacks.onError?.(err, fullResponse);
    } finally {
      if (flushTimer !== undefined) {
        clearInterval(flushTimer);
      }
    }
  }

  private getCompletionsUrl(): string {
    const base = this.config.url.trim().replace(/\/+$/, '');
    return `${base}/chat/completions`;
  }

  private ensureValidConfig(): void {
    if (!validateLlmConfig(this.config)) {
      throw new Error('Invalid LLM config');
    }
  }

  private isAbortError(error: unknown): boolean {
    return (
      error instanceof DOMException
      && error.name === 'AbortError'
    );
  }
}
