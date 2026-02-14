import { debugMode, debugLogs } from '../storage/settings.ts';

// ── Types ────────────────────────────────────────────────────────────

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  level: LogLevel;
  component: string;
  message: string;
  data?: unknown;
  timestamp: number;
}

export interface Logger {
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

// ── State ────────────────────────────────────────────────────────────

let debugEnabled = false;
let initialized = false;

const RING_BUFFER_MAX = 500;

// ── Initialization ───────────────────────────────────────────────────

async function ensureInitialized(): Promise<void> {
  if (initialized) return;
  initialized = true;

  try {
    debugEnabled = await debugMode.getValue();
    debugMode.watch((newVal: boolean) => {
      debugEnabled = newVal;
    });
  } catch {
    debugEnabled = false;
  }
}

void ensureInitialized();

// ── Formatting ───────────────────────────────────────────────────────

function formatTimestamp(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const ms = String(now.getMilliseconds()).padStart(3, '0');
  return `${h}:${m}:${s}.${ms}`;
}

function formatData(data: unknown): string {
  if (data === undefined) return '';
  if (data instanceof Error) return ` ${data.message}\n${data.stack ?? ''}`;
  try {
    return ` ${JSON.stringify(data)}`;
  } catch {
    return ` ${String(data)}`;
  }
}

// ── Console output ───────────────────────────────────────────────────

const CONSOLE_METHOD: Record<LogLevel, 'debug' | 'log' | 'warn' | 'error'> = {
  debug: 'debug',
  info: 'log',
  warn: 'warn',
  error: 'error',
};

function emit(level: LogLevel, component: string, message: string, data?: unknown): void {
  const tag = `[${level.toUpperCase()} ${formatTimestamp()} ${component}]`;
  const suffix = formatData(data);
  console[CONSOLE_METHOD[level]](`${tag} ${message}${suffix}`);
}

// ── Ring buffer persistence ──────────────────────────────────────────

let pendingFlush: ReturnType<typeof setTimeout> | null = null;
let buffer: LogEntry[] = [];

function scheduleFlush(): void {
  if (pendingFlush !== null) return;
  pendingFlush = setTimeout(() => {
    pendingFlush = null;
    void flushBuffer();
  }, 500);
}

async function flushBuffer(): Promise<void> {
  if (buffer.length === 0) return;
  const toFlush = buffer;
  buffer = [];

  try {
    const existing = await debugLogs.getValue();
    const merged = [...existing, ...toFlush];
    const trimmed = merged.length > RING_BUFFER_MAX
      ? merged.slice(merged.length - RING_BUFFER_MAX)
      : merged;
    await debugLogs.setValue(trimmed);
  } catch {}
}

function appendToBuffer(entry: LogEntry): void {
  buffer.push(entry);
  scheduleFlush();
}

// ── Factory ──────────────────────────────────────────────────────────

export function createLogger(component: string): Logger {
  function log(level: LogLevel, message: string, data?: unknown): void {
    const isError = level === 'error';

    if (!isError && !debugEnabled) return;

    emit(level, component, message, data);

    const entry: LogEntry = {
      level,
      component,
      message,
      timestamp: Date.now(),
    };
    if (data !== undefined) {
      entry.data = data instanceof Error ? { message: data.message, stack: data.stack } : data;
    }
    appendToBuffer(entry);
  }

  return Object.freeze({
    debug: (message: string, data?: unknown) => log('debug', message, data),
    info: (message: string, data?: unknown) => log('info', message, data),
    warn: (message: string, data?: unknown) => log('warn', message, data),
    error: (message: string, data?: unknown) => log('error', message, data),
  });
}

// ── Test helpers (exported for test use only) ────────────────────────

export function _setDebugEnabled(value: boolean): void {
  debugEnabled = value;
}

export function _getBuffer(): LogEntry[] {
  return buffer;
}

export function _clearBuffer(): void {
  buffer = [];
  if (pendingFlush !== null) {
    clearTimeout(pendingFlush);
    pendingFlush = null;
  }
}
