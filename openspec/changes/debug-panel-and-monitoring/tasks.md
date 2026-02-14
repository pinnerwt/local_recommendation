## 1. Types and Storage Schema

- [ ] 1.1 Define `LlmHistoryEntry` interface in `src/infra/messaging/contracts.ts` with fields: featureId, model, messages, response, inputTokens, outputTokens, durationMs, timestamp, error?, retryCount
- [ ] 1.2 Define `PerformanceMetric` interface in `src/infra/messaging/contracts.ts` with fields: operation, durationMs, metadata?, timestamp
- [ ] 1.3 Add `session:llmHistory` storage item in `src/infra/storage/settings.ts` — `storage.defineItem<LlmHistoryEntry[]>` with `fallback: []`
- [ ] 1.4 Add `session:performanceMetrics` storage item in `src/infra/storage/settings.ts` — `storage.defineItem<PerformanceMetric[]>` with `fallback: []`
- [ ] 1.5 Add ring buffer helper functions in `src/infra/storage/state-store.ts` — `appendLlmHistoryEntry()` (100 cap) and `appendPerformanceMetric()` (200 cap)
- [ ] 1.6 Write tests for ring buffer capping in storage helpers (verify oldest entries removed at cap)

## 2. withRetry Utility

- [ ] 2.1 Create `src/infra/retry.ts` with `withRetry<T>(fn, options?)` — exponential backoff, configurable maxAttempts (default 3), baseDelayMs (default 1000), maxDelayMs (default 10000)
- [ ] 2.2 Implement default `shouldRetry` predicate — retry on network errors (TypeError + "fetch"), HTTP 429, HTTP 5xx; no retry on 4xx or AbortError
- [ ] 2.3 Add retry logging via `createLogger('infra:retry')` — warn on each retry attempt, error when all attempts exhausted
- [ ] 2.4 Write `src/infra/retry.test.ts` — test first-attempt success, transient failure retry, all-attempts-exhausted, delay capping, shouldRetry predicate filtering, custom shouldRetry override

## 3. measureAsync Utility

- [ ] 3.1 Create `src/infra/performance/measure.ts` with `measureAsync<T>(operation, fn, metadata?)` — uses `performance.now()`, appends to `session:performanceMetrics` ring buffer
- [ ] 3.2 Implement debounced flush for perf metrics (same pattern as logger ring buffer — batch writes with setTimeout)
- [ ] 3.3 Ensure `measureAsync` records duration even when `fn()` throws (re-throws after recording)
- [ ] 3.4 Write `src/infra/performance/measure.test.ts` — test successful timing, failed timing still recorded, metadata passed through, debounced flush behavior

## 4. RPC Protocol and Handlers

- [ ] 4.1 Add `getDebugState`, `getLlmHistory`, `getPerformanceMetrics`, `getDebugLogs`, `openDebugPanel` to `ProtocolMap` in `src/infra/messaging/contracts.ts`
- [ ] 4.2 Implement `getDebugState` handler in `handlers.ts` — aggregate feature toggles + subscription tier gating + LLM config status + domain filter mode/count
- [ ] 4.3 Implement `getLlmHistory` handler — read `session:llmHistory`, support optional `limit` param, return reverse chronological
- [ ] 4.4 Implement `getPerformanceMetrics` handler — read `session:performanceMetrics`, support optional `limit` param, return reverse chronological
- [ ] 4.5 Implement `getDebugLogs` handler — read `session:debugLogs`, return all entries
- [ ] 4.6 Implement `openDebugPanel` handler — open/focus debug panel tab (same pattern as `openSettings` handler)
- [ ] 4.7 Add handler deps to `BackgroundHandlerDeps` interface and `createBackgroundHandlerDeps()`
- [ ] 4.8 Write tests for `getDebugState`, `getLlmHistory`, `getPerformanceMetrics`, `getDebugLogs`, `openDebugPanel` handlers

## 5. Instrumentation — LLM Calls

- [ ] 5.1 Wrap `requestCompletion` (non-streaming) in `handlers.ts` with `withRetry` — pass `shouldRetry` default
- [ ] 5.2 Wrap `requestCompletion` in `handlers.ts` with `measureAsync('llm:completion', ..., { featureId })` 
- [ ] 5.3 After LLM completion (success or failure), append `LlmHistoryEntry` to `session:llmHistory` — include truncated messages (200 chars), truncated response (500 chars), duration, tokens, retryCount, model
- [ ] 5.4 Record stream duration in stream handler — add `measureAsync('llm:stream', ...)` around the stream session's `done` promise
- [ ] 5.5 Update handler tests to verify retry wrapping, timing recording, and LLM history entry creation

## 6. Instrumentation — Bootstrap and Recommendations

- [ ] 6.1 Wrap `registry.activateAll()` call in `src/entrypoints/content/index.tsx` with `measureAsync('bootstrap:activateAll', ..., { domain, featureCount })`
- [ ] 6.2 Wrap full `bootstrapContentScript()` body with `measureAsync('bootstrap:total', ..., { domain })`
- [ ] 6.3 Wrap `deps.getRecommendations(data)` in `handlers.ts` with `measureAsync('recommendation:pipeline', ...)`
- [ ] 6.4 Update content script bootstrap tests to verify timing metrics are recorded
- [ ] 6.5 Update handler tests to verify recommendation pipeline timing

## 7. Fix Silent Catch Blocks

- [ ] 7.1 Add `createLogger('feature:discovery-feed')` and `log.error('feed signal reporting failed', error)` to `.catch()` in `src/features/discovery-feed/feed-signals.ts:29`
- [ ] 7.2 Add `createLogger('content:newtab')` and `log.error('feed load failed', error)` to catch block in `src/entrypoints/newtab/App.tsx` (preserve existing `setLoadState('error')` behavior)
- [ ] 7.3 Write tests verifying error logging in feed-signals catch and newtab catch

## 8. Settings Page — Developer Section Update

- [ ] 8.1 Add `openDebugPanel: () => Promise<void>` to `DeveloperDeps` interface in `src/entrypoints/settings/components/DeveloperSection.ts`
- [ ] 8.2 Add "Open Debug Panel" button to `createDeveloperSection` return — below toggle and description
- [ ] 8.3 Wire `openDebugPanel` in `createSectionDeps('developer', send)` in `section-config.ts` — calls `send('openDebugPanel')`
- [ ] 8.4 Update Developer section tests to verify button renders and calls `openDebugPanel`

## 9. Debug Panel — Page Entrypoint

- [ ] 9.1 Create `src/entrypoints/debug-panel/index.html` — same boilerplate as settings (title: "This Is All You Need Debug Panel")
- [ ] 9.2 Create `src/entrypoints/debug-panel/main.tsx` — React mount on `#root` (copy settings pattern)
- [ ] 9.3 Create `src/entrypoints/debug-panel/App.tsx` — tab-based layout with 5 tabs: Logs, Active Features, Storage, LLM History, Performance

## 10. Debug Panel — Components

- [ ] 10.1 Create `src/entrypoints/debug-panel/components/LogViewer.ts` — reads `getDebugLogs`, displays entries reverse-chronological, filter by level (all/debug/info/warn/error) and component substring, empty state message
- [ ] 10.2 Create `src/entrypoints/debug-panel/components/ActiveFeatures.ts` — reads `getDebugState`, displays feature enabled/gated status, subscription tier, LLM config status, domain filter mode/count
- [ ] 10.3 Create `src/entrypoints/debug-panel/components/StorageInspector.ts` — reads all local + session storage keys, displays JSON values, truncate >1000 chars with expandable toggle, read-only
- [ ] 10.4 Create `src/entrypoints/debug-panel/components/LlmHistory.ts` — reads `getLlmHistory`, displays entries reverse-chronological with featureId/model/duration/tokens/retryCount, error indicator for failures, empty state message
- [ ] 10.5 Create `src/entrypoints/debug-panel/components/PerfMetrics.ts` — reads `getPerformanceMetrics`, displays entries reverse-chronological with operation/duration/metadata, summary stats (count/avg/min/max grouped by operation), empty state message

## 11. Debug Panel — Tests

- [ ] 11.1 Write `src/entrypoints/debug-panel/debug-panel.test.ts` — test LogViewer filtering (level + component), empty state, entry rendering
- [ ] 11.2 Write tests for ActiveFeatures — verify feature state display, gating indicators, LLM config status
- [ ] 11.3 Write tests for StorageInspector — verify key/value display, truncation toggle
- [ ] 11.4 Write tests for LlmHistory — verify entry details, error indicator, empty state
- [ ] 11.5 Write tests for PerfMetrics — verify entry rendering, summary statistics calculation

## 12. Integration and Verification

- [ ] 12.1 Run full test suite (`bun test`) and verify all new + existing tests pass
- [ ] 12.2 Run `bun run build` and verify clean build with no errors
- [ ] 12.3 Verify debug-panel.html appears in `.output/chrome-mv3-dev/` build output
- [ ] 12.4 Update `TESTING_AND_DEBUGGING_GUIDE.md` — mark items 2-4 in Next Steps as complete, update "Debugging Infrastructure" section to document the debug panel, debug mode toggle, and new storage items
