import { createLogger } from './logging/logger.ts';

const log = createLogger('infra:retry');

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

function isRetryableError(error: unknown): boolean {
  if (error instanceof TypeError && String(error.message).includes('fetch')) {
    return true;
  }

  if (error instanceof Error) {
    const msg = error.message;
    if (msg.includes('429') || /5\d{2}/.test(msg)) {
      return true;
    }
  }

  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status: number }).status;
    if (status === 429 || (status >= 500 && status < 600)) {
      return true;
    }
  }

  if (error instanceof DOMException && error.name === 'AbortError') {
    return false;
  }

  return false;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options?: RetryOptions,
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 1000;
  const maxDelayMs = options?.maxDelayMs ?? 10000;
  const shouldRetry = options?.shouldRetry ?? isRetryableError;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (attempt === maxAttempts || !shouldRetry(error, attempt)) {
        log.error('all retry attempts exhausted', { attempt, maxAttempts, error });
        throw error;
      }

      const delay = Math.min(baseDelayMs * Math.pow(2, attempt - 1), maxDelayMs);
      log.warn('retrying after transient failure', { attempt, maxAttempts, delayMs: delay });
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}

export { isRetryableError as defaultShouldRetry };
