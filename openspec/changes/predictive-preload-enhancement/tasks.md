## 1. Transformers.js Local Embedder

- [x] 1.1 Write tests for `LocalEmbedder` in `src/infra/embedding/local-embedder.test.ts`: embed single text returns 384-dim vector, batch embed returns multiple vectors, vectors are L2-normalized (magnitude ≈ 1.0), `isReady()` false before init / true after, similar texts produce high cosine similarity, dissimilar texts produce low similarity. Use mock model pipeline for unit testing.
- [x] 1.2 Create `src/infra/embedding/local-embedder.ts` with `EmbedderDeps` interface (`loadModel` for DI) and `LocalEmbedder` interface (`embed`, `isReady`, `initialize`). Implement lazy model loading, batch embedding returning `number[][]`, L2 normalization of output vectors, and pipeline caching after first load.
- [x] 1.3 Create Web Worker file that loads `@xenova/transformers` dynamically, runs `pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')`, applies mean pooling + L2 normalization, and communicates via `postMessage`/`onmessage`.
- [x] 1.4 Verify `bun test src/infra/embedding/local-embedder.test.ts` passes.

## 2. IndexedDB Schema + Topic Preference Data Layer

- [x] 2.1 Write tests for DB migration and CRUD in `src/infra/memory/` and `src/infra/storage/state-store.test.ts`: v2→v3 upgrade creates `topicPreferences` store while preserving existing stores, put/get/getAll/delete/clear operations work, `updatedAt` is set on write.
- [x] 2.2 Add `TopicPreferenceRecord` type to `src/infra/memory/stores.ts` with fields: `topic` (string), `weight` (number), `embedding` (number[]), `modelId` (string), `updatedAt` (number). Add `topicPreferences` to `MemoryDBSchema`, `StoreName` union, and `STORE_NAMES` array. Bump `DB_VERSION` from 2 to 3.
- [x] 2.3 Add v3 migration in `src/infra/memory/db.ts` `openDatabase` upgrade handler: create `topicPreferences` object store with `keyPath: 'topic'` if not exists, guarded by `db.objectStoreNames.contains()`.
- [x] 2.4 Add accessor functions in `src/infra/storage/state-store.ts`: `getAllTopicPreferences`, `getTopicPreference`, `putTopicPreference`, `deleteTopicPreference`, `clearTopicPreferences`, following existing `getRecentHistory`/`getUserEmbedding` patterns.
- [x] 2.5 Verify `bun test src/infra/memory/` and `bun test src/infra/storage/state-store.test.ts` pass.

## 3. TopicPreferenceStore Scoring and Dedup Logic

- [x] 3.1 Write tests for `TopicPreferenceStore` in `src/infra/recommendation/topic-preference-store.test.ts`: insert creates entry with embedding, insert with >0.95 similarity merges weights, insert with <0.95 similarity creates new entry, exact match score returns stored weight, unknown topic score returns weighted mean of top-3, empty store score returns 0, `adjustWeight` modifies existing weight, `adjustWeight` on non-existent topic inserts, `getPreferenceProfile` returns all topics, `invalidateOnModelChange` clears embeddings when model differs.
- [x] 3.2 Create `src/infra/recommendation/topic-preference-store.ts` with `TopicPreferenceStoreDeps` interface (`embed`, `loadAll`, `save`, `remove`). Implement `denseCosineSimilarity` for pre-normalized vectors (dot product).
- [x] 3.3 Implement `insert(topic, weight)`: embed topic → compare all stored embeddings → merge if >0.95 similarity (additive weight) → otherwise create new entry → save.
- [x] 3.4 Implement `adjustWeight(topic, delta)`: find exact match → add delta → save. If not found, delegate to `insert`.
- [x] 3.5 Implement `score(topics)`: for each topic, exact match → stored weight; no match → embed → weighted mean top-3 `Σ(sim_i × w_i) / K`. Sum individual scores.
- [x] 3.6 Implement `getPreferenceProfile()` returning `Record<string, number>` and `invalidateOnModelChange(currentModelId)` that clears embeddings when model differs.
- [x] 3.7 Verify `bun test src/infra/recommendation/topic-preference-store.test.ts` passes.

## 4. Per-Visible-Content-Item Engagement Tracker

- [x] 4.1 Write tests for `ContentItemTracker` in `src/infra/engagement/content-item-tracker.test.ts`: items matching selector are tracked, item visible >3s triggers `onPositiveEngagement` with topics, item visible <1s triggers `onNegativeEngagement` with topics, click triggers positive engagement, topics extracted on first visibility and cached for subsequent, fallback selectors used when no ExtractionPlan.
- [x] 4.2 Create `src/infra/engagement/content-item-tracker.ts` with `ContentItem` interface (`id`, `element`, `text`, `topics`, `url`) and `ContentItemTrackerDeps` interface (`extractTopics`, `onPositiveEngagement`, `onNegativeEngagement`, `getContentItemSelector`).
- [x] 4.3 Implement content item discovery: use `getContentItemSelector()` or fall back to `article, [role="article"], .post, .card`. Generate stable IDs per item.
- [x] 4.4 Implement IntersectionObserver-based viewport tracking with dwell-time measurement: start timer on enter, stop on leave. Classify >3s as positive, <1s as negative, 1-3s as no signal. Add click handler for immediate positive signal.
- [x] 4.5 Implement topic caching: on first visibility, extract text → call `extractTopics` → cache on `ContentItem`. Reuse cached topics on subsequent observations.
- [x] 4.6 Verify `bun test src/infra/engagement/content-item-tracker.test.ts` passes.

## 5. Batch Preference Processor

- [x] 5.1 Write tests for `PreferenceBatchProcessor` in `src/infra/recommendation/preference-batch-processor.test.ts`: `buffer(event)` adds to buffer, `process()` calls `adjustWeight` for each topic, positive→+1.0 / negative→-1.0, buffer cleared after success, buffer survives simulated worker restart via storage persistence, partial failure preserves remaining events.
- [x] 5.2 Create `src/infra/recommendation/preference-batch-processor.ts` with `PreferenceBatchDeps` interface (`topicStore`, `getBufferedEvents`, `clearBuffer`, `persistBuffer`) and `EngagementEvent` type.
- [x] 5.3 Implement `buffer(event)`: add to in-memory array + persist full buffer to `chrome.storage.local`.
- [x] 5.4 Implement `process()`: load buffered events → for each event, for each topic, call `adjustWeight(topic, ±1.0)` → clear buffer on success. Handle partial failures by persisting remaining events.
- [x] 5.5 Verify `bun test src/infra/recommendation/preference-batch-processor.test.ts` passes.

## 6. Simplify Predictor: Remove Boosting, Extend Context

- [x] 6.1 Update tests in `src/features/predictive-preload/predictive-preload.test.ts`: add tests for `topicPreferences` in `PredictionContext`, remove tests for `getHistory` dep, remove tests for boosting behavior, verify predict() does filter→dedup→clamp→sort→cap3 only.
- [x] 6.2 Add `topicPreferences?: Record<string, number>` to `PredictionContext` in `predictor.ts`.
- [x] 6.3 Remove `getHistory` from `PredictorDeps`. Remove all boosting logic (`boostedConfidence`, `outgoingUrls`, `historyUrls`, `+0.05`, `+0.02`). Simplified `predict()`: filter current URL → dedup → clamp [0,1] → sort → cap at 3.
- [x] 6.4 Verify `bun test src/features/predictive-preload/predictive-preload.test.ts` passes and `grep -n "boostedConfidence\|outgoingUrls\|historyUrls\|0\.05\|0\.02" src/features/predictive-preload/predictor.ts` returns no matches.

## 7. Message Types + Background Handlers

- [x] 7.1 Add 4 message types to `ProtocolMap` in `src/infra/messaging/contracts.ts`: `getTopicPreferences(): Record<string, number>`, `scoreTopics(data: { topics: string[] }): number`, `bufferEngagementEvent(data: { type: 'positive' | 'negative'; topics: string[]; url: string }): void`, `fetchPageViaTab(data: { url: string }): { content: string } | null`.
- [x] 7.2 Write handler tests in `src/entrypoints/background/handlers.test.ts`: `getTopicPreferences` returns profile, `scoreTopics` returns score, `bufferEngagementEvent` buffers event, `fetchPageViaTab` creates/closes tab in finally block with 10s timeout and URL validation.
- [x] 7.3 Register handlers in `src/entrypoints/background/handlers.ts`: wire each message type to its implementation. `fetchPageViaTab`: create background tab → wait for load (10s timeout) → `executeScript` to extract `innerText` → truncate 8000 chars → close tab in `finally` → return content.
- [x] 7.4 Initialize `TopicPreferenceStore` and `PreferenceBatchProcessor` in `src/entrypoints/background/index.ts`: wire deps to state-store + local embedder, register `chrome.alarms` listener for `job:preference-batch`, restore signal buffer on startup.
- [x] 7.5 Verify `bun test src/entrypoints/background/handlers.test.ts` passes.

## 8. Integration Wiring + Real Page Fetch + Full Regression

- [x] 8.1 Update integration tests in `src/features/predictive-preload/predictive-preload.test.ts`: test that preferences are fetched and included in LLM prompt, test graceful degradation when preferences fail, test `fetchPageViaTab` used for pre-summarization with URL fallback, test navigate emits positive engagement event, test dismiss emits negative engagement event, verify `getHistory: async () => []` is removed.
- [x] 8.2 Wire enriched prediction context in `src/features/predictive-preload/index.ts`: in `initialize()`, call `sendMessage('getTopicPreferences')` → include in `PredictionContext.topicPreferences`. Update LLM system prompt and user message JSON. Graceful degradation on failure.
- [x] 8.3 Wire per-item engagement tracking in `mount()`: create `ContentItemTracker` with `extractTopics` via `sendMessage('requestCompletion')`, `onPositiveEngagement`/`onNegativeEngagement` via `sendMessage('bufferEngagementEvent')`, `getContentItemSelector` from `activePlan?.primaryLinkSelector`. Disconnect in `unmount()`.
- [x] 8.4 Wire real page fetch for pre-summarization: change `fetchAndExtract` dep to call `sendMessage('fetchPageViaTab', { url })`. Wire `llmSummarize` to summarize real content. Fall back to URL-based summary when fetch returns null.
- [x] 8.5 Add positive engagement signal on navigate: in `onNavigate` callback, emit `sendMessage('bufferEngagementEvent', { type: 'positive', topics, url })`.
- [x] 8.6 Remove `getHistory: async () => []` from Predictor construction.
- [x] 8.7 Run full regression: `bun test src/features/predictive-preload/`, `bun test src/entrypoints/background/handlers.test.ts`, `bun test src/infra/recommendation/`, `bun test src/infra/embedding/`, `bun test src/infra/engagement/`, `bun test src/infra/memory/`, `bun test src/infra/messaging/`. Verify `grep -rn "boostedConfidence\|getHistory.*\[\]" src/features/predictive-preload/` returns no matches. Verify `bun test` full suite passes with 0 failures.
