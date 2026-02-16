## 1. VectorStore Core Service

- [x] 1.1 Add `VectorEntryRecord` type to `src/infra/memory/stores.ts` — fields: `id` (string), `embedding` (number[]), `metadata` ({ label, weight, domain, lastSeen, modelId }). Add `vectorEntries` to `MemoryDBSchema`, `StoreName` union, and `STORE_NAMES` array.
- [x] 1.2 Bump `DB_VERSION` to 4 in `stores.ts`. Add `vectorEntries` object store creation in `db.ts` `onupgradeneeded` handler with keyPath `id` and index `by-lastSeen` on `metadata.lastSeen`. Use existing guard pattern: `if (!db.objectStoreNames.contains('vectorEntries'))`.
- [x] 1.3 Add CRUD accessor functions in state-store: `getAllVectorEntries()`, `putVectorEntry()`, `deleteVectorEntry()`, `clearVectorEntries()` following existing `topicPreferences` accessor patterns.
- [x] 1.4 Create `src/infra/vector-store/vector-store.ts` with `VectorStore` interface (`insert`, `adjustWeight`, `search`, `score`, `getAll`, `remove`, `clear`, `invalidateOnModelChange`) and brute-force cosine similarity implementation. Port `denseCosineSimilarity`, `DEDUP_THRESHOLD` (0.95), `TOP_K` (3), `ALPHA_CHANGE` (0.13), `ALPHA_REINFORCE` (0.048) from `topic-preference-store.ts`.
- [x] 1.5 Write tests in `src/infra/vector-store/vector-store.test.ts` — cover: insert with dedup (sim > 0.95 merges via EMA), insert without dedup (creates new entry), adjustWeight with direction-aware EMA, score with top-K weighted mean, score cold start returns 0, search returns sorted by similarity, remove/clear, invalidateOnModelChange, IndexedDB persistence across instances.
- [x] 1.6 Create `src/infra/vector-store/index.ts` barrel export.

## 2. Engagement Pipeline Adapter

- [x] 2.1 Update `PreferenceBatchDeps` interface in `preference-batch-processor.ts` — replace `adjustWeight: (topic: string, delta: number) => Promise<void>` with `embedTexts` and VectorStore deps (`adjustWeight` on embedding + `insert`).
- [x] 2.2 Update the per-topic loop in `preference-batch-processor.ts` process() — embed each topic string, call `vectorStore.adjustWeight(embedding, delta)`, fall back to `vectorStore.insert(topic, delta, embedding)` if no match found.
- [x] 2.3 Update `handlers.ts` DI wiring — create VectorStore instance with embedder and IndexedDB accessors, inject into batch processor. Replace `topicStore` with `vectorStore` in handler deps.
- [x] 2.4 Update `scoreTopics` RPC handler in `handlers.ts` — embed topics first, then call `vectorStore.score(embedding)` instead of `topicStore.score(topics)`.
- [x] 2.5 Update `getTopicPreferences` RPC handler — reconstruct profile from `vectorStore.getAll()` mapping entries to `{ label: weight }`.
- [x] 2.6 Update tests in `preference-batch-processor.test.ts` — replace topicStore mocks with VectorStore mocks, verify embed+adjustWeight call sequence.
- [x] 2.7 Update tests in `handlers.test.ts` — update `scoreTopics` handler test with VectorStore mock.

## 3. Migrate Predictive Preload Scoring

- [x] 3.1 Update `PredictorDeps` interface — remove `scoreTopics`, add `vectorStore: { score(embedding: number[]): Promise<number> }`. Remove `topicPreferences` from `PredictionContext`.
- [x] 3.2 Replace `predict()` scoring logic — remove `meanEmbedding()`, `dotProduct()`, `W_PAGE`, `W_PREF` constants. For each link: `confidence = vectorStore.score(linkEmbedding)`. Keep dedup-by-URL, clamping, MAX_PREDICTIONS=3.
- [x] 3.3 Update `index.ts` mount function — inject VectorStore dependency into Predictor, remove `scoreTopics` wiring.
- [x] 3.4 Update tests in `predictive-preload.test.ts` — replace `scoreTopics` mock with VectorStore mock, verify score() called per non-filtered link, cold start returns 0, dedup by URL still works.

## 4. Migrate Content Filter Scoring

- [x] 4.1 Update `AttentionScoreDeps` — remove `getUserEmbedding`, add `vectorStore` with `score` method and `embedTexts`. Remove import of sparse `cosineSimilarity` and `TopicVector`.
- [x] 4.2 Replace `computeInitialScore()` — embed page topics, call `vectorStore.score(topicEmbedding)`, map [-1, 1] → [0, 100] via `Math.round((score + 1) / 2 * 100)`. Remove local `topicsToVector()` helper.
- [x] 4.3 Update tests in `content-filter.test.ts` — verify score maps to [0, 100], cold start returns 50, idle decay unchanged.

## 5. Migrate Discovery Feed Scoring

- [x] 5.1 Update `ScorerDeps` — remove `getUserEmbedding`, add `scoreTopics`. Sparse `cosineSimilarity()` and `topicsToVector()` kept for Wave 3 cleanup.
- [x] 5.2 Replace relevance scoring in `RecommendationScorer.score()` — call `scoreTopics(candidate.topics)`, normalize to [0, 1] via `(score + 1) / 2`. Keep `0.5 × relevance + 0.25 × recency + 0.25 × engagement` formula.
- [x] 5.3 Update `CandidateGenDeps` — remove `getUserEmbedding`, add `scoreTopics`. Replace sparse cosine similarity filtering of trending content with `scoreTopics` query (threshold 0.35).
- [x] 5.4 Update tests in `engine.test.ts` — replace `getUserEmbedding` mocks with `scoreTopics` mocks, verify scoring formula preserved, verify candidate filtering.

## 6. Migrate Intent Labeling Scoring

- [x] 6.1 Update `ScoringDeps` — remove `batchScore`, add `scoreText` (VectorStore) and `generateReasons` (LLM). Keep `cacheGet`/`cachePut`.
- [x] 6.2 Restructure `scoreLinks()` — Phase 1: call `scoreText` per link, normalize `(raw + 1) / 2`. Phase 2: call `generateReasons` per batch for reason text.
- [x] 6.3 Update intent-labeling `index.ts` DI wiring — `scoreText` via `sendMessage('scoreTopics')`, `generateReasons` via `sendMessage('requestCompletion')`.
- [x] 6.4 Update tests in intent-labeling test files — verify `scoreText` and `generateReasons` mocks, caching, progress, 27/27 pass.

## 7. Remove Deprecated Code + Update Portability

- [x] 7.1 Verified no remaining references to `UserEmbeddingBuilder`, `createTopicPreferenceStore`, sparse `cosineSimilarity` (from scorer) — grep clean.
- [x] 7.2 Deleted `src/infra/recommendation/user-embedding.ts`. Moved `TopicVector` type to `stores.ts`, updated all imports. Removed `UserEmbeddingBuilder` tests from `profiling.test.ts`.
- [x] 7.3 Deleted `src/infra/recommendation/topic-preference-store.ts` and its test file. Updated `page-topic-extractor.ts` to import `denseCosineSimilarity` from `vector-store`.
- [x] 7.4 Removed sparse `cosineSimilarity()` and `topicsToVector()` from `scorer.ts`. Removed corresponding test from `engine.test.ts`.
- [x] 7.5 Updated `portability.ts` — added `vectorEntries` to `ExportedData`, export, and import handling. Kept `topicPreferences` for backward compatibility.
- [x] 7.6 Updated `portability.test.ts` — added `vectorEntries: []` to all `ExportedData` objects, updated schemaVersion assertions to 4.
- [x] 7.7 All changed tests pass (64/64).

## 8. Integration Testing + Handler Wiring

- [x] 8.1 Write data migration test — given old `topicPreferences` records in IndexedDB, verify VectorStore reads and inserts them on initialization.
- [x] 8.2 Verify `background/index.ts` creates VectorStore instance and injects it into all handler deps.
- [x] 8.3 Verify all RPC handlers using VectorStore are correctly wired: `scoreTopics`, `getTopicPreferences`, `bufferEngagementEvent` → batch processor → VectorStore.
- [x] 8.4 Run full test suite: `bun test` — 1054 pass, 0 fail.
- [x] 8.5 Run TypeScript check: `bunx tsc --noEmit` — 0 new errors (only pre-existing TS18048 in landing_page/ and lifecycle.test.ts).
- [x] 8.6 Verify no dangling references: grep for `UserEmbeddingBuilder`, `createTopicPreferenceStore`, `topicsToVector`, `user-embedding`, `topic-preference-store` — 0 matches.
