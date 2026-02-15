## Context

The extension now has structured flow-logging (`createLogger`, `session:debugLogs` ring buffer, debug mode toggle in Settings → Developer section) and error logging in 38 of 42 catch blocks. However, there is no way to view logs, inspect runtime state, or diagnose performance issues from within the extension — developers must manually query `chrome.storage.session` from devtools. Token usage tracking exists (`local:tokenUsageRecords`, Token Usage settings section) but there is no LLM latency tracking, no feature activation timing, and zero retry logic for transient failures.

**Existing infrastructure this builds on:**
- `createLogger(component)` → frozen `{ debug, info, warn, error }` with ring buffer flush to `session:debugLogs` (500 cap, 500ms debounce)
- `storage.defineItem<T>('scope:key', { fallback })` pattern in `src/infra/storage/settings.ts`
- WXT unlisted page pattern: `src/entrypoints/settings/` with `index.html` + `main.tsx` + `App.tsx` + section components
- RPC message pattern: `register('handlerName', async ({ data }) => ...)` in `handlers.ts` with `BackgroundHandlerDeps` injection
- `SectionId` / `SECTION_DEFINITIONS` / `SectionDepsMap` / `createSectionDeps()` pattern for settings sections
- `OpenAiCompatibleClient` with `requestCompletion()` (sync) and `streamCompletion()` (SSE streaming) in `src/infra/llm/client.ts`
- `BackgroundHandlerDeps` wraps LLM client methods with token counting in `createBackgroundHandlerDeps()`

## Goals / Non-Goals

**Goals:**
- Provide an in-extension debug panel page for viewing logs, active features, storage state, LLM history, and performance metrics
- Add performance timing infrastructure for LLM calls and feature activation
- Add retry with exponential backoff for transient LLM and network failures
- Track LLM request/response pairs with latency for debugging
- Fix the 2 remaining silent catch blocks
- Make the debug panel accessible from the Settings → Developer section

**Non-Goals:**
- Real-time streaming log viewer (polling on manual refresh is sufficient for v1)
- Persistent performance metrics across sessions (session storage is sufficient)
- Retry for streaming LLM calls (only sync `requestCompletion` — streaming has its own abort/reconnect flow)
- Custom Chrome DevTools panel (too limited for extension API access)
- Automated alerting or performance thresholds
- Modifying existing Token Usage section (it stays as-is in settings)

## Decisions

### Decision 1: Debug panel as a WXT unlisted page

**Choice:** New unlisted page at `src/entrypoints/debug-panel/` following the settings page pattern.

**Alternatives considered:**
- *Expand the Developer settings section* — Too much content (log viewer, storage inspector, LLM history, metrics table). Settings sections are meant to be compact config forms, not dashboards.
- *Chrome DevTools panel* — Limited access to extension storage APIs from devtools context. Would require complex message passing and can't use `wxt/utils/storage` directly.
- *Separate browser tab (external page)* — No access to extension APIs without background messaging. Same pattern as settings but with worse ergonomics.

**Rationale:** Follows the proven `settings/` pattern exactly — `index.html`, `main.tsx`, `App.tsx` with React, section-based layout. The page reads all data through RPC handlers (same as settings), so it works within the extension's messaging architecture. Accessible via `chrome.runtime.getURL('/debug-panel.html')`.

**Structure:**
```
src/entrypoints/debug-panel/
├── index.html          # Boilerplate HTML (copy settings pattern)
├── main.tsx            # React mount (copy settings pattern)
├── App.tsx             # Tab-based layout with 5 panels
└── components/
    ├── LogViewer.ts        # Reads session:debugLogs, filters by level/component
    ├── ActiveFeatures.ts   # Shows feature toggles + subscription tier gating
    ├── StorageInspector.ts # Dumps all local + session storage keys/values
    ├── LlmHistory.ts       # Shows recent LLM calls with latency/tokens
    └── PerfMetrics.ts      # Shows operation timing table
```

### Decision 2: Session-scoped ring buffers for LLM history and perf metrics

**Choice:** Two new session storage ring buffers — `session:llmHistory` (100 entries) and `session:performanceMetrics` (200 entries) — following the `session:debugLogs` pattern.

**Alternatives considered:**
- *Local storage* — Grows unbounded across sessions; needs manual cleanup. Performance data loses relevance after browser restart anyway.
- *In-memory only* — Lost on service worker restart (Chrome can kill the service worker at any time). Session storage survives worker restarts within the same browser session.
- *Larger buffer sizes* — Diminishing returns; 100 LLM calls and 200 timing records is plenty for debugging a single session.

**Rationale:** Session storage auto-clears on browser close (no cleanup needed), survives service worker restarts, and the ring buffer pattern is already proven with `debugLogs`. Smaller caps than debugLogs (500) because each entry is larger (LLM history includes request/response text).

**Types:**
```typescript
// In src/infra/messaging/contracts.ts
interface LlmHistoryEntry {
  featureId: string;
  model: string;
  messages: Array<{ role: string; content: string }>; // truncated to first 200 chars each
  response: string;        // truncated to 500 chars
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  timestamp: number;
  error?: string;          // if the call failed
  retryCount: number;      // 0 = succeeded first try
}

interface PerformanceMetric {
  operation: string;       // e.g., 'llm:requestCompletion', 'bootstrap:activateAll'
  durationMs: number;
  metadata?: Record<string, unknown>;  // e.g., { featureId, domain }
  timestamp: number;
}
```

**Storage definitions** (in `src/infra/storage/settings.ts`):
```typescript
export const llmHistory = storage.defineItem<LlmHistoryEntry[]>(
  'session:llmHistory', { fallback: [] }
);
export const performanceMetrics = storage.defineItem<PerformanceMetric[]>(
  'session:performanceMetrics', { fallback: [] }
);
```

### Decision 3: Generic `withRetry()` utility with exponential backoff

**Choice:** Standalone `withRetry<T>(fn, options)` in `src/infra/retry.ts` — generic async function wrapper.

**Alternatives considered:**
- *Build retry into `OpenAiCompatibleClient`* — Couples retry logic to the LLM client. We also need retry for `refreshLicenseFromBackend()` and other network calls.
- *Middleware/decorator pattern* — Over-engineered for 4-5 call sites. A simple function wrapper is sufficient.
- *Library (e.g., p-retry)* — Adds a dependency for ~20 lines of code. Not worth it.

**Rationale:** A pure function with no dependencies, testable in isolation, reusable across LLM and network calls.

**API:**
```typescript
interface RetryOptions {
  maxAttempts?: number;      // default: 3
  baseDelayMs?: number;      // default: 1000
  maxDelayMs?: number;       // default: 10000
  shouldRetry?: (error: unknown, attempt: number) => boolean;  // default: retries on network/5xx errors
}

async function withRetry<T>(fn: () => Promise<T>, options?: RetryOptions): Promise<T>;
```

**Default `shouldRetry`:** Retries on network errors (`TypeError: Failed to fetch`), HTTP 429 (rate limit), and 5xx errors. Does NOT retry on 4xx (auth, validation) or abort errors.

**Instrumentation:** `withRetry` logs each retry attempt via `createLogger('infra:retry')` and records final duration + retryCount for the LLM history entry.

**Call sites:**
1. `handlers.ts` → `requestCompletion` (sync LLM calls only, not streaming)
2. `handlers.ts` → `refreshLicenseFromBackend` (backend API call)
3. `handlers.ts` → `getCheckoutUrl` / `getBillingPortalUrl` (Stripe API calls)

### Decision 4: `measureAsync()` utility for performance timing

**Choice:** `measureAsync<T>(operation, fn, metadata?)` in `src/infra/performance/measure.ts` that wraps an async function, records duration to the perf metrics ring buffer, and returns the result.

**Alternatives considered:**
- *Inline `Date.now()` before/after* — Repetitive, error-prone, no centralized recording.
- *Decorator* — TypeScript decorators require experimental flags and don't work well with standalone functions.

**Rationale:** One-line instrumentation at each call site. Internally uses `performance.now()` for sub-ms precision, writes to `session:performanceMetrics` ring buffer via the same debounced flush pattern as `debugLogs`.

**API:**
```typescript
async function measureAsync<T>(
  operation: string,
  fn: () => Promise<T>,
  metadata?: Record<string, unknown>,
): Promise<T>;
```

**Instrumentation points:**
1. `handlers.ts` → wrap `requestCompletion` call (operation: `llm:completion`)
2. `handlers.ts` → wrap `streamCompletion` done promise (operation: `llm:stream`)
3. `content/index.tsx` → wrap `registry.activateAll()` (operation: `bootstrap:activateAll`)
4. `content/index.tsx` → wrap full `bootstrapContentScript()` (operation: `bootstrap:total`)
5. `handlers.ts` → wrap `runRecommendations()` (operation: `recommendation:pipeline`)

### Decision 5: RPC handlers for debug data (not direct storage reads)

**Choice:** Three new RPC handlers in `handlers.ts` — `getDebugState`, `getLlmHistory`, `getPerformanceMetrics`.

**Alternatives considered:**
- *Read storage directly from the debug panel page* — Works for `wxt/utils/storage` items, but breaks the established pattern where all data flows through the background worker via RPC. Also can't aggregate data from multiple sources (e.g., combining feature toggles + subscription status into one response).

**Rationale:** Consistent with how the settings page works. The background worker is the single source of truth. `getDebugState` aggregates feature toggles, subscription status, domain filter state, and LLM config validity into one response.

**Handler signatures:**
```typescript
// In ProtocolMap
getDebugState(): {
  features: Record<string, { enabled: boolean; gated: boolean }>;
  llmConfigured: boolean;
  filterMode: 'whitelist' | 'blacklist';
  domainCount: number;
  subscriptionTier: string;
};
getLlmHistory(data: { limit?: number }): LlmHistoryEntry[];
getPerformanceMetrics(data: { limit?: number }): PerformanceMetric[];
```

### Decision 6: Debug panel access from Developer section

**Choice:** Add `openDebugPanel` function to `DeveloperDeps` and an "Open Debug Panel" button in the Developer section. Background handler opens/reuses the debug panel tab (same pattern as `openSettings`).

**Rationale:** Discoverable from the only place developers already go (Settings → Developer). Follows the exact same tab-open-or-focus pattern used by `openSettings` handler.

## Risks / Trade-offs

**[Ring buffer truncation loses context]** → LLM history truncates message content to 200 chars per message and 500 chars for response. Mitigation: These are debugging hints, not full transcripts. Developers can enable debug mode + check console for full output.

**[Session storage size limits]** → Chrome session storage has a 10MB quota for extensions. With truncated entries, 100 LLM history entries ≈ 100KB and 200 perf metrics ≈ 20KB — well within limits. Mitigation: Ring buffer caps prevent unbounded growth.

**[Retry adds latency to failing requests]** → 3 attempts with exponential backoff means up to ~7 seconds before final failure (1s + 2s + 4s). Mitigation: Default `shouldRetry` only retries on transient errors (network, 429, 5xx). User-facing operations (streaming chat) are not wrapped with retry.

**[Performance overhead of `measureAsync`]** → Adds `performance.now()` + storage write per instrumented call. Mitigation: Storage writes are debounced (same as debug logs), and we only instrument 5 call sites — not hot loops.

**[Debug panel tab could confuse non-developer users]** → Only accessible through Settings → Developer section which requires enabling debug mode first. Low risk of accidental discovery.
