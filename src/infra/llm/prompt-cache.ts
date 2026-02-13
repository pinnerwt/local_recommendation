import type { CompletionRequest } from '../messaging/contracts.ts';

type ChatMessage = CompletionRequest['messages'][number];

export interface PromptCacheOptions {
  ttlMs?: number;
}

export interface PromptCacheResult {
  response: string;
  fromCache: boolean;
}

interface CacheEntry {
  response: string;
  timestamp: number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000;

export function hashMessages(messages: ChatMessage[]): string {
  const source = JSON.stringify(messages);
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) | 0;
  }
  return `h${hash.toString(16)}`;
}

export class PromptCache {
  private readonly ttlMs: number;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(options: PromptCacheOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
  }

  get(messages: ChatMessage[]): PromptCacheResult | null {
    const key = hashMessages(messages);
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (this.isExpired(entry.timestamp)) {
      this.cache.delete(key);
      return null;
    }

    return { response: entry.response, fromCache: true };
  }

  set(messages: ChatMessage[], response: string): void {
    const key = hashMessages(messages);
    this.cache.set(key, {
      response,
      timestamp: Date.now(),
    });
  }

  async getOrSet(
    messages: ChatMessage[],
    producer: () => Promise<string>,
  ): Promise<PromptCacheResult> {
    const existing = this.get(messages);
    if (existing) {
      return existing;
    }

    const response = await producer();
    this.set(messages, response);
    return { response, fromCache: false };
  }

  private isExpired(timestamp: number): boolean {
    return Date.now() - timestamp > this.ttlMs;
  }
}
