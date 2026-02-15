## Why

The flow-logging infrastructure (`createLogger`, ring buffer, debug mode toggle) was added in the previous change, giving the extension structured error and debug logging. However, there is no way to **view** those logs, inspect runtime state, or diagnose performance issues from within the extension. Developers must manually inspect `chrome.storage.session` and the service worker console. Additionally, all 42 catch blocks now log errors but zero have retry logic — every failure is terminal. There is also no latency tracking for LLM calls or feature activation, making it impossible to diagnose slow operations. This change adds the observability layer on top of the logging foundation: a debug panel UI, retry resilience, and performance instrumentation.

## What Changes

- **Debug Panel page**: New extension page (WXT unlisted page) providing a developer dashboard with:
  - Log viewer reading from the `session:debugLogs` ring buffer with level/component filtering
  - Active features display showing which features are enabled, their toggle state, and subscription tier gating
  - Storage inspector showing current values of all storage items (local + session)
  - LLM request/response history showing recent completions with token counts and latency
  - Performance metrics table showing operation timings (LLM latency, feature activation duration)
- **Performance timing infrastructure**: New `PerformanceMetric` type and `session:performanceMetrics` ring buffer for recording operation durations (LLM calls, feature activation, recommendation pipeline)
- **LLM call history tracking**: New `session:llmHistory` ring buffer storing recent LLM request/response pairs with latency, token counts, and feature ID
- **Retry with exponential backoff**: New `withRetry()` utility wrapping LLM calls and network operations (license refresh, backend API) with configurable max attempts and backoff
- **Remaining silent catch fixes**: Instrument the 2 remaining silent catches (`feed-signals.ts:29`, `newtab/App.tsx`) with `log.error`
- **Developer section link**: Add "Open Debug Panel" button in the settings Developer section

## Capabilities

### New Capabilities

- `debug-panel`: Debug panel page with log viewer, active features display, storage inspector, LLM history, and performance metrics dashboard
- `performance-monitoring`: Performance timing infrastructure — `PerformanceMetric` type, `session:performanceMetrics` ring buffer, `measureAsync()` utility, and instrumentation of key operations (LLM calls, feature activation, recommendation pipeline)

### Modified Capabilities

- `settings-page`: Add "Open Debug Panel" button to Developer section that opens the debug panel as a background tab
- `flow-logging`: Add `session:llmHistory` ring buffer for LLM request/response tracking; add `session:performanceMetrics` storage item definition; extend `LogEntry` with optional `durationMs` field
- `extension-core`: Add `withRetry()` utility with exponential backoff for LLM and network operations; fix 2 remaining silent catch blocks; instrument feature activation and bootstrap with performance timing

## Impact

- **New files**: `src/entrypoints/debug-panel/` (page entrypoint + components), `src/infra/performance/` (timing utilities), `src/infra/retry.ts`
- **Modified files**: `src/infra/logging/logger.ts` (LLM history + perf metrics storage), `src/infra/storage/settings.ts` (new session storage items), `src/infra/llm/client.ts` (wrap with retry + timing), `src/entrypoints/background/handlers.ts` (wrap network calls with retry), `src/entrypoints/settings/components/DeveloperSection.ts` (add debug panel link), `src/entrypoints/settings/section-config.ts` (developer deps update), `src/entrypoints/content/index.tsx` (bootstrap timing), `src/features/discovery-feed/feed-signals.ts` (fix silent catch), `src/entrypoints/newtab/App.tsx` (fix silent catch)
- **New storage items**: `session:llmHistory` (LLM call records), `session:performanceMetrics` (timing records)
- **New RPC handlers**: `getDebugState` (active features + storage summary), `getLlmHistory`, `getPerformanceMetrics`
- **Dependencies**: None (pure infrastructure, no new packages)
