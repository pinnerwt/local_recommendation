## 1. VectorStore Core Service

- [x] 1.1 Add `VectorEntryRecord` type to `src/infra/memory/stores.ts` — fields: `id` (string), `embedding` (number[]), `metadata` ({ label, weight, domain, lastSeen, modelId }). Add `vectorEntries` to `MemoryDBSchema`, `StoreName` union, and `STORE_NAMES` array.
- [x] 1.2 Bump `DB_VERSION` to 4 in `stores.ts`. Add `vectorEntries` object store creation in `db.ts` `onupgradeneeded` handler with keyPath `id` and index `by-lastSeen` on `metadata.lastSeen`. Use existing guard pattern: `if (!db.objectStoreNames.contains('vectorEntries'))`.
- [x] 1.3 Add CRUD accessor functions in state-store: `getAllVectorEntries()`, `putVectorEntry()`, `deleteVectorEntry()`, `clearVectorEntries()` following existing `topicPreferences` accessor patterns.
- [x] 1.4 Create `src/infra/vector-store/vector-store.ts` with `VectorStore` interface (`insert`, `adjustWeight`, `search`, `score`, `getAll`, `remove`, `clear`, `invalidateOnModelChange`) and brute-force cosine similarity implementation. Port `denseCosineSimilarity`, `DEDUP_THRESHOLD` (0.95), `TOP_K` (3), `ALPHA_CHANGE` (0.13), `ALPHA_REINFORCE` (0.048) from `topic-preference-store.ts`.
- [x] 1.5 Write tests in `src/infra/vector-store/vector-store.test.ts` — cover: insert with dedup (sim > 0.95 merges via EMA), insert without dedup (creates new entry), adjustWeight with direction-aware EMA, score with top-K weighted mean, score cold start returns 0, search returns sorted by similarity, remove/clear, invalidateOnModelChange, IndexedDB persistence across instances.
- [x] 1.6 Create `src/infra/vector-store/index.ts` barrel export.

## 2. Engagement Pipeline Adapter

- [ ] 2.1 Update `PreferenceBatchDeps` interface in `preference-batch-processor.ts` — replace `adjustWeight: (topic: string, delta: number) => Promise<void>` with `embedTexts` and VectorStore deps (`adjustWeight` on embedding + `insert`).
- [ ] 2.2 Update the per-topic loop in `preference-batch-processor.ts` process() — embed each topic string, call `vectorStore.adjustWeight(embedding, delta)`, fall back to `vectorStore.insert(topic, delta, embedding)` if no match found.
- [ ] 2.3 Update `handlers.ts` DI wiring — create VectorStore instance with embedder and IndexedDB accessors, inject into batch processor. Replace `topicStore` with `vectorStore` in handler deps.
- [ ] 2.4 Update `scoreTopics` RPC handler in `handlers.ts` — embed topics first, then call `vectorStore.score(embedding)` instead of `topicStore.score(topics)`.
- [ ] 2.5 Update `getTopicPreferences` RPC handler — reconstruct profile from `vectorStore.getAll()` mapping entries to `{ label: weight }`.
- [ ] 2.6 Update tests in `preference-batch-processor.test.ts` — replace topicStore mocks with VectorStore mocks, verify embed+adjustWeight call sequence.
- [ ] 2.7 Update tests in `handlers.test.ts` — update `scoreTopics` handler test with VectorStore mock.

## 3. Migrate Predictive Preload Scoring

- [ ] 3.1 Update `PredictorDeps` interface — remove `scoreTopics`, add `vectorStore: { score(embedding: number[]): Promise<number> }`. Remove `topicPreferences` from `PredictionContext`.
- [ ] 3.2 Replace `predict()` scoring logic — remove `meanEmbedding()`, `dotProduct()`, `W_PAGE`, `W_PREF` constants. For each link: `confidence = vectorStore.score(linkEmbedding)`. Keep dedup-by-URL, clamping, MAX_PREDICTIONS=3.
- [ ] 3.3 Update `index.ts` mount function — inject VectorStore dependency into Predictor, remove `scoreTopics` wiring.
- [ ] 3.4 Update tests in `predictive-preload.test.ts` — replace `scoreTopics` mock with VectorStore mock, verify score() called per non-filtered link, cold start returns 0, dedup by URL still works.

## 4. Migrate Content Filter Scoring

- [ ] 4.1 Update `AttentionScoreDeps` — remove `getUserEmbedding`, add `vectorStore` with `score` method and `embedTexts`. Remove import of sparse `cosineSimilarity` and `TopicVector`.
- [ ] 4.2 Replace `computeInitialScore()` — embed page topics, call `vectorStore.score(topicEmbedding)`, map [-1, 1] → [0, 100] via `Math.round((score + 1) / 2 * 100)`. Remove local `topicsToVector()` helper.
- [ ] 4.3 Update tests in `content-filter.test.ts` — verify score maps to [0, 100], cold start returns 50, idle decay unchanged.

## 5. Migrate Discovery Feed Scoring

- [ ] 5.1 Update `ScorerDeps` — remove `getUserEmbedding`, add `vectorStore` and `embedTexts`. Remove sparse `cosineSimilarity()` and `topicsToVector()` from `scorer.ts`.
- [ ] 5.2 Replace relevance scoring in `RecommendationScorer.score()` — embed candidate topics, call `vectorStore.score(topicEmbedding)`, normalize to [0, 1] via `(score + 1) / 2`. Keep `0.5 × relevance + 0.25 × recency + 0.25 × engagement` formula.
- [ ] 5.3 Update `CandidateGenDeps` — remove `getUserEmbedding`, add `vectorStore` and `embedTexts`. Replace sparse cosine similarity filtering of trending content with VectorStore query (threshold 0.35).
- [ ] 5.4 Update tests in `engine.test.ts` — replace sparse embedding mocks with VectorStore mocks, verify scoring formula preserved, verify candidate filtering.

## 6. Migrate Intent Labeling Scoring

- [ ] 6.1 Update `ScoringDeps` — remove `batchScore`, add `vectorStore` with `score` method, `embedTexts`, and `generateReasons` for LLM reason generation. Keep `cacheGet`/`cachePut`.
- [ ] 6.2 Restructure `scoreLinks()` — Phase 1: embed each link text, call `vectorStore.score(linkEmbedding)`, normalize to [0, 1]. Phase 2: for links above display threshold, call LLM for reason text only. Cache scores and reasons independently.
- [ ] 6.3 Update intent-labeling `index.ts` DI wiring — inject VectorStore and embedder, create `generateReasons` function wrapping the LLM prompt.
- [ ] 6.4 Update tests in intent-labeling test files — verify VectorStore called for numeric score, LLM called only for reason text, caching works for both, progress callback fires correctly, cold start scores at 0.

## 7. Remove Deprecated Code + Update Portability

- [ ] 7.1 Verify no remaining references to `UserEmbeddingBuilder`, `createTopicPreferenceStore`, sparse `cosineSimilarity` (from scorer) using `lsp_find_references` and grep.
- [ ] 7.2 Delete `src/infra/recommendation/user-embedding.ts` and its test file.
- [ ] 7.3 Delete `src/infra/recommendation/topic-preference-store.ts` and its test file.
- [ ] 7.4 Remove sparse `cosineSimilarity()` and `topicsToVector()` exports from `scorer.ts` (if no remaining references after feature migrations).
- [ ] 7.5 Update `portability.ts` — export: read from `vectorEntries` store instead of `topicPreferences`. Import: write to `vectorEntries`, handle legacy `topicPreferences` format by transforming records. Update `ExportedData` type and `_meta.counts`.
- [ ] 7.6 Update `portability.test.ts` — test new export/import format, test legacy format import transformation.
- [ ] 7.7 Run full test suite `bun test` — verify no broken imports or dangling references.

## 8. Integration Testing + Handler Wiring

- [ ] 8.1 Write data migration test — given old `topicPreferences` records in IndexedDB, verify VectorStore reads and inserts them on initialization.
- [ ] 8.2 Verify `background/index.ts` creates VectorStore instance and injects it into all handler deps.
- [ ] 8.3 Verify all RPC handlers using VectorStore are correctly wired: `scoreTopics`, `getTopicPreferences`, `bufferEngagementEvent` → batch processor → VectorStore.
- [ ] 8.4 Run full test suite: `bun test` — 0 failures.
- [ ] 8.5 Run TypeScript check: `bunx tsc --noEmit` — 0 errors.
- [ ] 8.6 Verify no dangling references: grep for `UserEmbeddingBuilder`, `createTopicPreferenceStore` in `src/` — 0 matches.
