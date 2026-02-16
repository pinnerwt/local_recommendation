# Unified Vector Store for Scoring

## TL;DR

> **Quick Summary**: Replace all per-feature scoring (predictive preload, content filter, discovery feed, intent labeling) with a single vector store backed by IndexedDB. Current context becomes the query; stored preference vectors with metadata return scores. Eliminates the sparse/dense embedding split and per-feature scoring formulas.
> 
> **Deliverables**:
> - `src/infra/vector-store/` — VectorStore service (dense embeddings + metadata, k-NN search, IndexedDB persistence)
> - Migrated scoring in all 4 features (predictive-preload, content-filter, discovery-feed, intent-labeling)
> - Removed: sparse UserEmbeddingBuilder, sparse cosineSimilarity, topic-preference-store (absorbed), per-feature scoring formulas
> - Updated: engagement pipeline writes to vector store instead of topic-preference-store
> - All existing + new tests passing
> 
> **Estimated Effort**: Large
> **Parallel Execution**: YES - 3 waves
> **Critical Path**: Task 1 (VectorStore) → Task 2 (Pipeline adapter) → Tasks 3-6 (feature migrations, parallel) → Task 7 (cleanup) → Task 8 (integration)

---

## Context

### Original Request
User identified that the codebase has fragmented scoring: each feature implements its own formula pulling from scattered sources (sparse TopicVectors, dense embeddings, LLM calls). The `topic-preference-store.ts` is already a proto-vector store. User wants to generalize this pattern into a unified vector store that ALL features query.

### Interview Summary
**Key Discussions**:
- **Design choice**: Option 2 — page context is the query, preference vectors are what's stored. Similarity naturally captures "how close is this to things I've liked."
- **Migration scope**: ALL 4 scoring features migrate (predictive preload, content filter, discovery feed, intent labeling)
- **Data pipeline**: Reuse existing engagement pipeline (ContentItemTracker → bufferEngagementEvent → PreferenceBatchProcessor with CUSUM → adjustWeight). Just swap the storage backend.
- **Cold start**: Return neutral score (0) when no vectors match above similarity threshold. Score range [-1, 1].
- **Two parallel embedding worlds identified**: Sparse `Record<string, number>` (scorer, candidate-gen, content-filter) vs Dense `number[384]` (topic-pref-store, predictor, page-topic-extractor). This change unifies them.

**Research Findings**:
- `topic-preference-store.ts` already does: embed → store with weight → cosine search → return `Σ(sim × weight) / K`
- EdgeVec: 170KB bundle, <3ms search at 50K vectors, built-in IndexedDB persistence, metadata filtering
- Brute-force viable for prototype (<10K vectors, ~50-100ms)
- Chrome MV3 supports WASM since Chrome 109; service workers need lazy-load pattern
- Current scoring formulas being replaced:
  - Predictor: `0.6 × dot(linkEmb, pageAvg) + 0.4 × normalize(scoreTopics())`
  - Scorer: `0.5 × cosineSim(userEmb, topicVec) + 0.25 × recency + 0.25 × engagement`
  - AttentionScore: `cosineSim(userEmb, topicVec) × 100`
  - Intent labeling: LLM `batchScore` → `{url, score, reason}`

### Metis Review
**Identified Gaps** (addressed):
- Cold start scoring: Neutral fallback at 0 (not 0.5) since range is [-1, 1]
- Intent labeling's "reason" field: LLM call kept for reason text, but scoring migrates to vector store
- Service worker lifecycle: EdgeVec has built-in IndexedDB lazy-load/persist
- Data migration: Existing topicPreference records must be migrated into new vector store format
- CUSUM detector state: Stays in chrome.storage.local, unchanged
- Portability/export: `portability.ts` must be updated for new store format

---

## Work Objectives

### Core Objective
Build a unified VectorStore service and migrate all 4 scoring features to query it, eliminating the fragmented sparse/dense dual-embedding architecture.

### Concrete Deliverables
- `src/infra/vector-store/vector-store.ts` — Core VectorStore interface + implementation
- `src/infra/vector-store/vector-store.test.ts` — Full test coverage
- `src/infra/vector-store/index.ts` — Public exports
- Updated `preference-batch-processor.ts` → writes to VectorStore
- Updated `predictor.ts` → queries VectorStore
- Updated `attention-score.ts` → queries VectorStore
- Updated `scorer.ts` → queries VectorStore
- Updated `intent-labeling/scoring.ts` → queries VectorStore
- Updated `handlers.ts` → wires VectorStore as dependency
- Updated `portability.ts` → exports/imports new store format
- Removed: `user-embedding.ts`, sparse `cosineSimilarity` from scorer, `topic-preference-store.ts`

### Definition of Done
- [ ] All features score via VectorStore.search() instead of per-feature formulas
- [ ] No references to sparse TopicVector scoring remain
- [ ] Cold start returns 0 for all features
- [ ] Existing engagement pipeline works with new store
- [ ] `bun test` passes all existing + new tests
- [ ] Data portability (export/import) works with new format

### Must Have
- VectorStore with dense 384-dim embeddings and metadata (weight, label, domain, lastSeen)
- k-NN search with cosine similarity
- IndexedDB persistence (survives service worker restarts)
- Direction-aware EMA weight updates (preserve ALPHA_CHANGE=0.13, ALPHA_REINFORCE=0.048 behavior)
- Dedup threshold (0.95 cosine similarity) on insert
- Neutral score (0) fallback when no matches above threshold
- TOP_K configurable (default 3)
- All 4 features migrated
- Migration path for existing topicPreference records

### Must NOT Have (Guardrails)
- Do NOT introduce external vector DB services (everything stays client-side/IndexedDB)
- Do NOT change the engagement detection logic (ContentItemTracker, dwell thresholds, CUSUM)
- Do NOT change the embedding model (keep all-MiniLM-L6-v2, 384-dim)
- Do NOT remove intent labeling's LLM "reason" generation (keep LLM for reason text)
- Do NOT change the RPC message protocol shape (callers should not need updates beyond handler wiring)
- Do NOT add premature abstractions (no "vector store provider" pattern — one implementation)
- Do NOT change the page-topic-extractor logic (still needed to produce query context)
- Do NOT change UI components (bubble, badges, dimmer, highlighter)

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks are verifiable WITHOUT any human action.

### Test Decision
- **Infrastructure exists**: YES (`bun test`, co-located `*.test.ts`)
- **Automated tests**: TDD (per AGENTS.md mandate)
- **Framework**: `bun test`

### If TDD Enabled

Each TODO follows RED-GREEN-REFACTOR:

**Task Structure:**
1. **RED**: Write failing test first
   - Test file: co-located `*.test.ts`
   - Test command: `bun test [file]`
   - Expected: FAIL (test exists, implementation doesn't)
2. **GREEN**: Implement minimum code to pass
   - Command: `bun test [file]`
   - Expected: PASS
3. **REFACTOR**: Clean up while keeping green
   - Command: `bun test [file]`
   - Expected: PASS (still)

### Agent-Executed QA Scenarios (MANDATORY — ALL tasks)

**Verification Tool by Deliverable Type:**

| Type | Tool | How Agent Verifies |
|------|------|-------------------|
| **VectorStore service** | Bash (bun test) | Run unit tests, verify k-NN results, check IndexedDB persistence |
| **Feature migration** | Bash (bun test) | Run feature test suites, verify scoring produces valid [-1, 1] range |
| **Integration** | Bash (bun test) | Run full test suite, verify no regressions |

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately):
└── Task 1: VectorStore core service (TDD)

Wave 2 (After Wave 1):
├── Task 2: Engagement pipeline adapter
├── Task 3: Migrate predictive-preload scoring
├── Task 4: Migrate content-filter scoring
├── Task 5: Migrate discovery-feed scoring
└── Task 6: Migrate intent-labeling scoring

Wave 3 (After Wave 2):
├── Task 7: Remove deprecated code + update portability
└── Task 8: Integration testing + handler wiring
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 2, 3, 4, 5, 6 | None (foundation) |
| 2 | 1 | 3, 4, 5, 6 | None |
| 3 | 1, 2 | 7, 8 | 4, 5, 6 |
| 4 | 1, 2 | 7, 8 | 3, 5, 6 |
| 5 | 1, 2 | 7, 8 | 3, 4, 6 |
| 6 | 1, 2 | 7, 8 | 3, 4, 5 |
| 7 | 3, 4, 5, 6 | 8 | None |
| 8 | 7 | None | None (final) |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Agents |
|------|-------|-------------------|
| 1 | 1 | `task(category="deep", load_skills=[], run_in_background=false)` |
| 2 | 2, 3, 4, 5, 6 | Task 2 sequential after 1, then 3-6 parallel via `run_in_background=true` |
| 3 | 7, 8 | Sequential `task(category="quick", ...)` then `task(category="unspecified-low", ...)` |

---

## TODOs

- [ ] 1. Build VectorStore core service (TDD)

  **What to do**:
  - Create `src/infra/vector-store/vector-store.ts` with interface:
    ```typescript
    interface VectorEntry {
      id: string;
      embedding: number[];  // 384-dim, L2-normalized
      metadata: {
        label: string;       // human-readable topic
        weight: number;      // [-1, 1] preference score
        domain: string;      // source domain
        lastSeen: number;    // timestamp
        modelId: string;     // embedding model version
      };
    }

    interface SearchResult {
      entry: VectorEntry;
      similarity: number;   // cosine similarity to query
    }

    interface VectorStore {
      insert(label: string, weight: number, embedding: number[], metadata?: Partial<VectorEntry['metadata']>): Promise<void>;
      adjustWeight(embedding: number[], delta: number): Promise<void>;
      search(queryEmbedding: number[], topK?: number): Promise<SearchResult[]>;
      score(queryEmbedding: number[], topK?: number): Promise<number>;
      getAll(): Promise<VectorEntry[]>;
      remove(id: string): Promise<void>;
      clear(): Promise<void>;
      invalidateOnModelChange(currentModelId: string): Promise<void>;
    }
    ```
  - Implement with brute-force cosine similarity first (can swap to EdgeVec later)
  - Use IndexedDB for persistence (new object store `vectorEntries` in `db.ts`)
  - **Insert logic**: Embed label → find nearest existing (cosine sim) → if sim > `DEDUP_THRESHOLD` (0.95), merge weights via direction-aware EMA (preserve `ALPHA_CHANGE=0.13`, `ALPHA_REINFORCE=0.048`); else create new entry
  - **search()**: Return top-K entries sorted by cosine similarity to query embedding
  - **score()**: Search top-K → if no results above `MIN_SIMILARITY_THRESHOLD`, return 0 (cold start). Otherwise return `Σ(similarity × weight) / K`
  - **adjustWeight()**: Find nearest entry by embedding → apply direction-aware EMA to weight
  - Add `vectorEntries` object store to `db.ts` schema (bump DB_VERSION to 4)
  - Create `src/infra/vector-store/index.ts` barrel export

  **Must NOT do**:
  - Do NOT implement EdgeVec/WASM yet — brute-force first, optimize later
  - Do NOT add provider abstraction — one concrete implementation
  - Do NOT change the embedding model or dimension

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Core infrastructure module with careful interface design, persistence logic, EMA math, and dedup — needs thorough autonomous problem-solving
  - **Skills**: []
    - No specialized skills needed — pure TypeScript + IndexedDB

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 1 (solo)
  - **Blocks**: Tasks 2, 3, 4, 5, 6
  - **Blocked By**: None

  **References**:

  **Pattern References** (existing code to follow):
  - `src/infra/recommendation/topic-preference-store.ts` — This IS the proto-vector store being generalized. Copy the `insert()` dedup logic (lines 33-67), `score()` top-K weighted mean (lines 87-122), `denseCosineSimilarity()` function (lines 24-28), direction-aware EMA constants and logic
  - `src/infra/memory/stores.ts:68-74` — `TopicPreferenceRecord` structure to inform `VectorEntry` schema
  - `src/infra/memory/db.ts:83-87` — How to add a new IndexedDB object store (follow the `topicPreferences` pattern for `vectorEntries`)

  **API/Type References**:
  - `src/infra/memory/stores.ts:78-142` — `MemoryDBSchema` interface — must extend with `vectorEntries` store definition
  - `src/infra/memory/stores.ts:146-165` — `StoreName` type and `STORE_NAMES` array — must add `'vectorEntries'`

  **Test References**:
  - `src/infra/recommendation/topic-preference-store.test.ts` — Test patterns for insert/dedup/score/adjustWeight. Mirror these tests for VectorStore.
  - `src/infra/memory/db.test.ts` — IndexedDB test setup pattern (`globalThis.indexedDB = new IDBFactory()`)

  **WHY Each Reference Matters**:
  - `topic-preference-store.ts` is THE source of truth for scoring math — the VectorStore must produce identical behavior for the same inputs
  - `db.ts` shows the migration pattern — adding a new store requires bumping `DB_VERSION` and handling `onupgradeneeded`
  - `stores.ts` is the central type registry — all storage schemas live here

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file created: `src/infra/vector-store/vector-store.test.ts`
  - [ ] Tests cover: insert with dedup (sim > 0.95 merges), insert without dedup (creates new), adjustWeight with EMA, score with top-K weighted mean, score cold start returns 0, search returns sorted by similarity, remove/clear, invalidateOnModelChange
  - [ ] `bun test src/infra/vector-store/vector-store.test.ts` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Insert deduplicates similar topics
    Tool: Bash (bun test)
    Preconditions: Test file exists with mock embedder
    Steps:
      1. Insert "machine learning" with weight 0.8 and embedding [0.5, 0.5, ...]
      2. Insert "ML algorithms" with weight 0.6 and embedding [0.51, 0.49, ...] (sim > 0.95)
      3. Call getAll()
      4. Assert: only 1 entry exists (merged)
      5. Assert: weight is EMA-merged (alpha=0.048 reinforcing: 0.048*0.6 + 0.952*0.8 ≈ 0.79)
    Expected Result: Dedup merges similar entries via EMA
    Evidence: bun test output captured

  Scenario: Score returns 0 on cold start (empty store)
    Tool: Bash (bun test)
    Preconditions: Empty vector store
    Steps:
      1. Call score() with any query embedding
      2. Assert: result === 0
    Expected Result: Neutral fallback for empty store
    Evidence: bun test output captured

  Scenario: Score returns weighted mean of top-K matches
    Tool: Bash (bun test)
    Preconditions: Store has 5 entries with known embeddings and weights
    Steps:
      1. Call score() with query embedding close to 3 of the 5 entries
      2. Assert: result equals Σ(similarity × weight) / 3 for the top-3 matches
      3. Assert: result is in range [-1, 1]
    Expected Result: Correct weighted mean calculation
    Evidence: bun test output captured

  Scenario: Direction-aware EMA on adjustWeight
    Tool: Bash (bun test)
    Preconditions: Store has entry with weight +0.8
    Steps:
      1. Call adjustWeight with delta -0.5 (opposing direction)
      2. Assert: new weight uses ALPHA_CHANGE (0.13): 0.13 * (-0.5) + 0.87 * 0.8 = 0.631
      3. Call adjustWeight with delta +0.3 (reinforcing direction)
      4. Assert: new weight uses ALPHA_REINFORCE (0.048)
    Expected Result: Opposing changes adapt faster than reinforcing ones
    Evidence: bun test output captured

  Scenario: IndexedDB persistence survives reload
    Tool: Bash (bun test)
    Preconditions: Test with fake-indexeddb
    Steps:
      1. Create VectorStore, insert 3 entries
      2. Create new VectorStore instance (simulates service worker restart)
      3. Call getAll() on new instance
      4. Assert: 3 entries present with correct data
    Expected Result: Data persists across instances
    Evidence: bun test output captured
  ```

  **Evidence to Capture:**
  - [ ] `bun test src/infra/vector-store/vector-store.test.ts` full output

  **Commit**: YES
  - Message: `feat(vector-store): add VectorStore service with IndexedDB persistence`
  - Files: `src/infra/vector-store/vector-store.ts`, `src/infra/vector-store/vector-store.test.ts`, `src/infra/vector-store/index.ts`, `src/infra/memory/stores.ts`, `src/infra/memory/db.ts`
  - Pre-commit: `bun test src/infra/vector-store/vector-store.test.ts`

---

- [ ] 2. Adapt engagement pipeline to write to VectorStore

  **What to do**:
  - Update `PreferenceBatchProcessor` dependencies to accept VectorStore's `adjustWeight` and `insert` instead of topic-preference-store's
  - The `adjustWeight(topic, delta)` call in `preference-batch-processor.ts` (line 75) currently calls `topicStore.adjustWeight(topic, delta)`. Change to:
    1. Embed the topic string
    2. Call `vectorStore.adjustWeight(embedding, delta)` — which finds nearest entry and applies EMA
    3. If no match found (new topic), call `vectorStore.insert(topic, delta, embedding)`
  - Update `handlers.ts` to wire VectorStore into the batch processor dependency injection
  - Update `scoreTopics` RPC handler to use `vectorStore.score()` instead of `topicStore.score()`
  - Update `getTopicPreferences` RPC handler to reconstruct profile from `vectorStore.getAll()`

  **Must NOT do**:
  - Do NOT change CUSUM detector logic
  - Do NOT change engagement event buffering
  - Do NOT change ContentItemTracker
  - Do NOT change the 5-minute alarm interval

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Adapter work — swapping one dependency for another with minimal logic changes
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO (must follow Task 1)
  - **Parallel Group**: Wave 2 (sequential start, then unlocks 3-6)
  - **Blocks**: Tasks 3, 4, 5, 6
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/preference-batch-processor.ts:69-79` — The loop calling `adjustWeight(topic, delta)` per topic — this is what changes
  - `src/entrypoints/background/handlers.ts:390-395` — Dependency injection site where `topicStore` is wired. Replace with `vectorStore`
  - `src/entrypoints/background/handlers.ts:873-887` — `scoreTopics` and `embedTexts` RPC handlers — `scoreTopics` must call `vectorStore.score()` after embedding

  **API/Type References**:
  - `src/infra/recommendation/preference-batch-processor.ts:10-17` — `PreferenceBatchDeps` interface — `adjustWeight` signature changes from `(topic: string, delta: number)` to embedding-aware version
  - `src/infra/vector-store/vector-store.ts` — New VectorStore interface from Task 1

  **Test References**:
  - `src/infra/recommendation/preference-batch-processor.test.ts` — Existing tests that must still pass with updated deps
  - `src/entrypoints/background/handlers.test.ts:475-478` — `scoreTopics` handler test — must update mock

  **WHY Each Reference Matters**:
  - `preference-batch-processor.ts:69-79` is the exact code being modified — the per-topic loop
  - `handlers.ts:390-395` is the DI wiring site — where the old store gets swapped for the new one
  - Existing tests prove current behavior — they must be updated to use VectorStore mocks but verify same behavior

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Updated tests in `preference-batch-processor.test.ts` to use VectorStore mock
  - [ ] Updated tests in `handlers.test.ts` for `scoreTopics` handler
  - [ ] `bun test src/infra/recommendation/preference-batch-processor.test.ts` → PASS
  - [ ] `bun test src/entrypoints/background/handlers.test.ts` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Batch processor writes to VectorStore
    Tool: Bash (bun test)
    Preconditions: Mock VectorStore, buffered engagement events
    Steps:
      1. Buffer 3 positive events with topics ["react", "hooks", "state"]
      2. Call process()
      3. Assert: vectorStore.insert or adjustWeight called for each topic
      4. Assert: delta values correct (+1.0 for positive, boosted if CUSUM triggers)
    Expected Result: Engagement events flow through to VectorStore
    Evidence: bun test output captured

  Scenario: scoreTopics RPC returns VectorStore score
    Tool: Bash (bun test)
    Preconditions: VectorStore with known entries
    Steps:
      1. Call scoreTopics handler with topics ["AI", "productivity"]
      2. Assert: handler embeds topics, calls vectorStore.score()
      3. Assert: returned score matches expected value
    Expected Result: RPC endpoint wired to VectorStore
    Evidence: bun test output captured
  ```

  **Commit**: YES
  - Message: `refactor(engagement): wire engagement pipeline to VectorStore`
  - Files: `src/infra/recommendation/preference-batch-processor.ts`, `src/infra/recommendation/preference-batch-processor.test.ts`, `src/entrypoints/background/handlers.ts`, `src/entrypoints/background/handlers.test.ts`
  - Pre-commit: `bun test src/infra/recommendation/preference-batch-processor.test.ts && bun test src/entrypoints/background/handlers.test.ts`

---

- [ ] 3. Migrate predictive-preload scoring to VectorStore

  **What to do**:
  - Replace `Predictor` class scoring logic:
    - **Current**: `confidence = 0.6 × dot(linkEmb, avgPageCluster) + 0.4 × normalize(scoreTopics())`
    - **New**: `confidence = vectorStore.score(linkEmbedding, topK=3)` — embed link text, query VectorStore, get weighted similarity score
  - Remove `PredictorDeps.scoreTopics` — no longer needed (VectorStore handles both signals)
  - Keep `PredictorDeps.embedTexts` — still needed to embed link anchor text
  - Remove `meanEmbedding()` and `dotProduct()` helper functions (no longer used)
  - Remove `W_PAGE` and `W_PREF` constants
  - Update `PredictionContext` to remove `topicPreferences` field
  - Update `index.ts` mount function to inject VectorStore dependency

  **Must NOT do**:
  - Do NOT change link filtering logic (MIN_LINK_TEXT_LENGTH, GENERIC_ANCHORS)
  - Do NOT change MAX_PREDICTIONS (3)
  - Do NOT change PreSummarizer logic (MIN_CONFIDENCE=0.3, MAX_SUMMARIES=1)
  - Do NOT change the Up Next bubble UI
  - Do NOT change page-topic-extractor

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Focused replacement of one scoring formula with VectorStore query — scope is narrow and clear
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 4, 5, 6)
  - **Blocks**: Task 7, 8
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/predictor.ts:57-107` — The entire `predict()` method being replaced. Lines 85-90 are the formula: `W_PAGE * pageSimilarity + W_PREF * normalizedPref`
  - `src/features/predictive-preload/predictor.ts:37-51` — `dotProduct()` and `meanEmbedding()` — being removed
  - `src/features/predictive-preload/index.ts:229-236` — Where `Predictor` deps are wired (embedTexts, scoreTopics). Remove scoreTopics, add vectorStore.

  **API/Type References**:
  - `src/features/predictive-preload/predictor.ts:1-18` — `Prediction`, `PredictionContext`, `PredictorDeps` interfaces. Remove `scoreTopics` from deps, remove `topicPreferences` from context.
  - `src/infra/vector-store/vector-store.ts` — `VectorStore.score()` method signature from Task 1

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:45-46` — Mock setup for `embedTexts` and `scoreTopics`. Remove scoreTopics mock, add vectorStore mock.
  - `src/features/predictive-preload/predictive-preload.test.ts:573-583` — Integration test verifying embedding + scoring flow

  **WHY Each Reference Matters**:
  - `predictor.ts:85-90` is the exact formula being replaced — must understand it to verify equivalent behavior
  - `index.ts:229-236` is the DI wiring — must update to inject VectorStore
  - Test file has ~900 lines — many tests mock `scoreTopics`, all need updating

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Updated `predictive-preload.test.ts` with VectorStore mock
  - [ ] Tests cover: link scoring via VectorStore, cold start returns 0, dedup by URL still works
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Predictor scores links via VectorStore
    Tool: Bash (bun test)
    Preconditions: Mock VectorStore with entries, mock embedTexts
    Steps:
      1. Create prediction context with 5 outgoing links
      2. Call predict()
      3. Assert: VectorStore.score() called once per non-filtered link
      4. Assert: predictions sorted by confidence descending
      5. Assert: max 3 predictions returned
    Expected Result: Scoring delegated to VectorStore
    Evidence: bun test output captured

  Scenario: Cold start produces empty predictions
    Tool: Bash (bun test)
    Preconditions: Empty VectorStore (score returns 0 for everything)
    Steps:
      1. Create prediction context with links
      2. Call predict()
      3. Assert: all predictions have confidence 0
      4. Assert: PreSummarizer receives no predictions above MIN_CONFIDENCE (0.3)
    Expected Result: No bubble shown on cold start
    Evidence: bun test output captured
  ```

  **Commit**: YES (groups with Tasks 4, 5, 6)
  - Message: `refactor(predictive-preload): migrate scoring to VectorStore`
  - Files: `src/features/predictive-preload/predictor.ts`, `src/features/predictive-preload/index.ts`, `src/features/predictive-preload/predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/`

---

- [ ] 4. Migrate content-filter scoring to VectorStore

  **What to do**:
  - Replace `AttentionScoreTracker.computeInitialScore()`:
    - **Current**: `cosineSimilarity(sparseUserEmbedding, sparseTopicVector) × 100`
    - **New**: Embed page topics → `vectorStore.score(topicEmbedding, topK=3)` → scale to 0-100 range: `Math.max(0, Math.min(100, Math.round((score + 1) / 2 * 100)))`
  - Remove `AttentionScoreDeps.getUserEmbedding` — no longer needed
  - Add VectorStore + embedder to deps instead
  - Keep `adjustForIdle()` unchanged (operates on the computed score, not the source)
  - Remove local `topicsToVector()` helper
  - Remove import of sparse `cosineSimilarity` from `scorer.ts`

  **Must NOT do**:
  - Do NOT change idle decay logic (IDLE_THRESHOLD_SECONDS=30, DECREMENT_STEP_SECONDS=10)
  - Do NOT change the 0-100 score range (just change how initial score is derived)
  - Do NOT change section-dimmer, highlighter, or distraction-detector

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single file change — swap one scoring formula for VectorStore query
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 5, 6)
  - **Blocks**: Task 7, 8
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/features/content-filter/attention-score.ts:35-41` — `computeInitialScore()` method being replaced
  - `src/features/content-filter/attention-score.ts:22-28` — Local `topicsToVector()` being removed
  - `src/features/content-filter/attention-score.ts:1-2` — Imports of sparse `cosineSimilarity` and `TopicVector` being removed

  **Test References**:
  - `src/features/content-filter/content-filter.test.ts` — Existing tests to update with VectorStore mock

  **WHY Each Reference Matters**:
  - `attention-score.ts:35-41` is the 6 lines being rewritten — the entire scoring change is here
  - The score must still output 0-100 range (UI thresholds: <30 dimmed, >80 highlighted)

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Updated `content-filter.test.ts` with VectorStore mock
  - [ ] Tests cover: score maps to 0-100, cold start returns 50 (neutral in 0-100 scale = (0+1)/2×100), idle decay still works
  - [ ] `bun test src/features/content-filter/content-filter.test.ts` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Attention score uses VectorStore
    Tool: Bash (bun test)
    Preconditions: Mock VectorStore returning score 0.6 for test topics
    Steps:
      1. Call computeInitialScore(["react", "hooks"])
      2. Assert: VectorStore.score() called with embedded topics
      3. Assert: returned score is 80 ((0.6 + 1) / 2 × 100 = 80)
    Expected Result: Score correctly maps [-1,1] to [0,100]
    Evidence: bun test output captured

  Scenario: Cold start maps to neutral 50
    Tool: Bash (bun test)
    Preconditions: Empty VectorStore (returns 0)
    Steps:
      1. Call computeInitialScore(["unknown topic"])
      2. Assert: score is 50 ((0 + 1) / 2 × 100 = 50)
    Expected Result: Neutral score when no preferences exist
    Evidence: bun test output captured
  ```

  **Commit**: YES (groups with Tasks 3, 5, 6)
  - Message: `refactor(content-filter): migrate attention scoring to VectorStore`
  - Files: `src/features/content-filter/attention-score.ts`, `src/features/content-filter/content-filter.test.ts`
  - Pre-commit: `bun test src/features/content-filter/`

---

- [ ] 5. Migrate discovery-feed scoring to VectorStore

  **What to do**:
  - Replace `RecommendationScorer` relevance scoring:
    - **Current**: `relevanceScore = cosineSimilarity(sparseUserEmb, sparseTopicVec)`
    - **New**: Embed candidate topics → `vectorStore.score(topicEmbedding, topK=3)` → normalize to [0, 1] range: `(score + 1) / 2`
  - Keep `recencyScore` computation (24-hour half-life decay) — this is time-based, not preference-based
  - Keep `engagementPrediction` computation (dwell-time based) — also not preference-based
  - Update `totalScore` formula: `0.5 × vectorStoreScore + 0.25 × recencyScore + 0.25 × engagementPrediction`
  - Remove `ScorerDeps.getUserEmbedding` — no longer needed
  - Add VectorStore + embedder to deps
  - Remove local `topicsToVector()` helper
  - Remove import of sparse `cosineSimilarity` from `scorer.ts`
  - Update `CandidateGenerator` to use VectorStore for similarity filtering instead of sparse cosine sim

  **Must NOT do**:
  - Do NOT change recency decay formula (24-hour half-life)
  - Do NOT change engagement prediction formula (dwell / 300000)
  - Do NOT change RecommendationFilter (fatigue, diversity, exploit/explore ratio)
  - Do NOT change RecommendationPipeline stages or checkpointing
  - Do NOT change the 0.5/0.25/0.25 weight ratios (relevance source changes, but weights stay)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Moderate scope — scorer + candidate-gen changes, but logic is straightforward replacement
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 6)
  - **Blocks**: Task 7, 8
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/scorer.ts:81-89` — Scoring loop where `relevanceScore = cosineSimilarity(...)` — this line changes
  - `src/infra/recommendation/scorer.ts:31-53` — Sparse `cosineSimilarity()` and `topicsToVector()` — being removed from scorer (may still be used by filter — check references)
  - `src/infra/recommendation/candidate-gen.ts:99-116` — Trending content filtering uses sparse `cosineSimilarity` — must migrate

  **API/Type References**:
  - `src/infra/recommendation/scorer.ts:12-16` — `ScorerDeps` interface. `getUserEmbedding` replaced by VectorStore
  - `src/infra/recommendation/candidate-gen.ts:32-36` — `CandidateGenDeps` interface. `getUserEmbedding` replaced by VectorStore

  **Test References**:
  - `src/infra/recommendation/engine.test.ts` — End-to-end recommendation tests
  - `src/infra/recommendation/profiling.test.ts` — Performance profiling tests

  **WHY Each Reference Matters**:
  - `scorer.ts:81-89` is the core loop being modified — one line change per candidate
  - `candidate-gen.ts:99-116` is the secondary usage — filtering trending content by similarity
  - Tests prove current output ranges — must verify new scoring produces comparable distributions

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Updated scorer tests with VectorStore mock
  - [ ] Updated candidate-gen tests with VectorStore mock
  - [ ] Tests cover: relevance score via VectorStore, recency/engagement unchanged, total score formula preserved
  - [ ] `bun test src/infra/recommendation/` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Scorer uses VectorStore for relevance
    Tool: Bash (bun test)
    Preconditions: Mock VectorStore, 5 test candidates
    Steps:
      1. Call scorer.score(candidates)
      2. Assert: vectorStore.score() called per candidate
      3. Assert: totalScore = 0.5 × vectorStoreRelevance + 0.25 × recency + 0.25 × engagement
      4. Assert: all totalScores in [0, 1] range
    Expected Result: Scoring formula preserved with new relevance source
    Evidence: bun test output captured

  Scenario: Candidate generator filters trending via VectorStore
    Tool: Bash (bun test)
    Preconditions: Mock VectorStore, trending items with varied similarity
    Steps:
      1. Call generator.generate()
      2. Assert: trending items filtered by VectorStore similarity (threshold 0.35)
      3. Assert: low-similarity items excluded
    Expected Result: Trending filtering works with VectorStore
    Evidence: bun test output captured
  ```

  **Commit**: YES (groups with Tasks 3, 4, 6)
  - Message: `refactor(recommendation): migrate scorer and candidate-gen to VectorStore`
  - Files: `src/infra/recommendation/scorer.ts`, `src/infra/recommendation/candidate-gen.ts`, `src/infra/recommendation/engine.test.ts`
  - Pre-commit: `bun test src/infra/recommendation/`

---

- [ ] 6. Migrate intent-labeling scoring to VectorStore

  **What to do**:
  - Replace LLM `batchScore` for numeric scoring with VectorStore:
    - **Current**: LLM call per batch → `{url, score, reason}`
    - **New**: Embed each link text → `vectorStore.score(linkEmbedding)` → get numeric score. Keep LLM call ONLY for `reason` text generation (separate, lighter prompt).
  - Update `ScoringDeps.batchScore` to accept VectorStore dependency
  - Split scoring into two steps:
    1. **Score** (VectorStore): Fast, local. Produces numeric `score` per link.
    2. **Reason** (LLM): Optional, only for links above a display threshold. Produces human-readable `reason` string.
  - Update cache to store VectorStore-derived scores separately from LLM reasons
  - Keep progressive loading (onProgress callback)

  **Must NOT do**:
  - Do NOT remove the LLM reason generation entirely — users see "High relevance to your [topic] project"
  - Do NOT change badge color thresholds (>0.7 green, 0.4-0.7 yellow, <0.4 red)
  - Do NOT change batch size limits (10-20)
  - Do NOT change the caching mechanism

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Most complex migration — splitting a single LLM call into VectorStore scoring + LLM reasoning is a non-trivial architectural change
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 5)
  - **Blocks**: Task 7, 8
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/features/intent-labeling/scoring.ts:56-128` — Full `scoreLinks()` function being restructured
  - `src/features/intent-labeling/scoring.ts:1-5` — `ScoringDeps` interface — `batchScore` needs restructuring to separate scoring from reasoning

  **API/Type References**:
  - `src/features/intent-labeling/scoring.ts:11-15` — `LinkScore` type — keep shape, change how `score` is derived
  - `src/infra/vector-store/vector-store.ts` — `VectorStore.score()` from Task 1

  **Test References**:
  - Intent labeling test files in `src/features/intent-labeling/` — update mocks and assertions

  **WHY Each Reference Matters**:
  - `scoring.ts:56-128` is the entire function being restructured — understand the batch/cache/progress pattern to preserve it
  - `ScoringDeps` interface change affects callers in `index.ts` — DI wiring must match

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Updated intent-labeling tests with VectorStore mock
  - [ ] Tests cover: numeric score from VectorStore, reason from LLM (separate call), caching works for both, progress callback fires correctly
  - [ ] `bun test src/features/intent-labeling/` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Link scoring uses VectorStore for numeric score
    Tool: Bash (bun test)
    Preconditions: Mock VectorStore, mock LLM, 10 test links
    Steps:
      1. Call scoreLinks(links)
      2. Assert: vectorStore.score() called per uncached link
      3. Assert: LLM called only for reason text (not scoring)
      4. Assert: each result has { url, score (from VectorStore), reason (from LLM) }
    Expected Result: Scoring split between VectorStore and LLM
    Evidence: bun test output captured

  Scenario: Cold start scores at 0, maps to neutral badge
    Tool: Bash (bun test)
    Preconditions: Empty VectorStore
    Steps:
      1. Call scoreLinks with links
      2. Assert: all scores are 0
      3. Assert: badge logic maps 0 to red/dimmed (<0.4 threshold)
    Expected Result: New users see neutral state
    Evidence: bun test output captured
  ```

  **Commit**: YES (groups with Tasks 3, 4, 5)
  - Message: `refactor(intent-labeling): split scoring (VectorStore) from reasoning (LLM)`
  - Files: `src/features/intent-labeling/scoring.ts`, `src/features/intent-labeling/` tests
  - Pre-commit: `bun test src/features/intent-labeling/`

---

- [ ] 7. Remove deprecated code + update portability

  **What to do**:
  - Delete `src/infra/recommendation/user-embedding.ts` (sparse UserEmbeddingBuilder — replaced by VectorStore)
  - Remove sparse `cosineSimilarity()` and `topicsToVector()` from `scorer.ts` IF no remaining references (check with lsp_find_references)
  - Delete or gut `src/infra/recommendation/topic-preference-store.ts` (absorbed into VectorStore)
  - Remove `topicPreferences` IndexedDB store from schema IF data has been migrated (or keep for backward compat during transition)
  - Update `src/infra/memory/portability.ts`:
    - Export: read from `vectorEntries` store instead of `topicPreferences`
    - Import: write to `vectorEntries` store
    - Update `_meta.counts` to include `vectorEntries` instead of `topicPreferences`
  - Update `src/infra/memory/stores.ts`: add `vectorEntries` types, update `StoreName` union
  - Remove unused imports across all modified files
  - Run `bun test` full suite to catch any remaining references

  **Must NOT do**:
  - Do NOT remove files that still have active references (verify with LSP first)
  - Do NOT break the export/import format in a way that loses existing user data
  - Do NOT remove the `topicPreferences` store without a migration path

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Cleanup task — deleting files and updating imports. Must use lsp_find_references to verify safety.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3 (sequential)
  - **Blocks**: Task 8
  - **Blocked By**: Tasks 3, 4, 5, 6

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/user-embedding.ts` — Entire file being deleted
  - `src/infra/recommendation/topic-preference-store.ts` — Entire file being deleted
  - `src/infra/memory/portability.ts:45-129` — Export/import logic needing update

  **Tool References**:
  - Use `lsp_find_references` on `UserEmbeddingBuilder`, `createTopicPreferenceStore`, sparse `cosineSimilarity` to verify no remaining callers before deletion

  **Test References**:
  - `src/infra/memory/portability.test.ts` — Must update all fixtures referencing `topicPreferences`
  - `src/infra/recommendation/topic-preference-store.test.ts` — Being deleted along with source

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Updated portability tests for new store format
  - [ ] `bun test src/infra/memory/portability.test.ts` → PASS
  - [ ] `bun test` (full suite) → PASS (no broken imports)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: No dangling references to removed code
    Tool: Bash (grep)
    Steps:
      1. grep -r "UserEmbeddingBuilder" src/ --include="*.ts" (excluding test files of deleted modules)
      2. grep -r "createTopicPreferenceStore" src/ --include="*.ts"
      3. grep -r "topicPreferences" src/ --include="*.ts" (should only appear in migration/compat code)
      4. Assert: zero matches (or only in migration code)
    Expected Result: Clean removal with no orphaned references
    Evidence: grep output captured

  Scenario: Portability export/import works with new format
    Tool: Bash (bun test)
    Steps:
      1. Run portability test suite
      2. Assert: export includes vectorEntries data
      3. Assert: import correctly restores vectorEntries
    Expected Result: Data portability preserved
    Evidence: bun test output captured
  ```

  **Commit**: YES
  - Message: `refactor(cleanup): remove deprecated sparse embedding system and topic-preference-store`
  - Files: deleted files + updated portability + updated stores
  - Pre-commit: `bun test`

---

- [ ] 8. Integration testing + final handler wiring verification

  **What to do**:
  - Run full test suite: `bun test`
  - Verify all handler wiring in `handlers.ts` uses VectorStore
  - Verify the `background/index.ts` initialization creates VectorStore and injects it
  - Write a data migration test: given old `topicPreferences` records, verify they can be read and inserted into the new VectorStore on first boot
  - Verify build succeeds: `bun run build` (if build script exists)
  - Check for TypeScript errors: `bunx tsc --noEmit`

  **Must NOT do**:
  - Do NOT introduce new features
  - Do NOT change test infrastructure

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Verification and wiring check — no complex logic, but must be thorough
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3 (final)
  - **Blocks**: None (final task)
  - **Blocked By**: Task 7

  **References**:

  **Pattern References**:
  - `src/entrypoints/background/index.ts` — Service worker initialization — must create VectorStore instance
  - `src/entrypoints/background/handlers.ts` — All handler registrations — verify VectorStore injected

  **Acceptance Criteria**:

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Full test suite passes
    Tool: Bash (bun test)
    Steps:
      1. Run bun test (all tests)
      2. Assert: 0 failures
      3. Assert: no skipped tests (unless pre-existing)
    Expected Result: Complete green test suite
    Evidence: Full bun test output captured

  Scenario: TypeScript compilation clean
    Tool: Bash (bunx tsc --noEmit)
    Steps:
      1. Run TypeScript compiler in check mode
      2. Assert: 0 errors
    Expected Result: No type errors
    Evidence: tsc output captured

  Scenario: Data migration from old format
    Tool: Bash (bun test)
    Preconditions: Test with fake-indexeddb seeded with old topicPreference records
    Steps:
      1. Create VectorStore with migration logic
      2. Assert: old records readable and insertable into new format
      3. Assert: scores match between old and new for same inputs
    Expected Result: Seamless upgrade for existing users
    Evidence: bun test output captured
  ```

  **Commit**: YES
  - Message: `test(integration): verify unified VectorStore wiring and data migration`
  - Files: integration test files, `handlers.ts` (if wiring fixes needed), `background/index.ts`
  - Pre-commit: `bun test && bunx tsc --noEmit`

---

## Commit Strategy

| After Task | Message | Key Files | Verification |
|------------|---------|-----------|--------------|
| 1 | `feat(vector-store): add VectorStore service with IndexedDB persistence` | vector-store/*.ts, memory/stores.ts, memory/db.ts | `bun test src/infra/vector-store/` |
| 2 | `refactor(engagement): wire engagement pipeline to VectorStore` | preference-batch-processor.ts, handlers.ts | `bun test src/infra/recommendation/ && bun test src/entrypoints/background/` |
| 3 | `refactor(predictive-preload): migrate scoring to VectorStore` | predictor.ts, index.ts | `bun test src/features/predictive-preload/` |
| 4 | `refactor(content-filter): migrate attention scoring to VectorStore` | attention-score.ts | `bun test src/features/content-filter/` |
| 5 | `refactor(recommendation): migrate scorer and candidate-gen to VectorStore` | scorer.ts, candidate-gen.ts | `bun test src/infra/recommendation/` |
| 6 | `refactor(intent-labeling): split scoring (VectorStore) from reasoning (LLM)` | scoring.ts | `bun test src/features/intent-labeling/` |
| 7 | `refactor(cleanup): remove deprecated sparse embedding system and topic-preference-store` | deleted files, portability.ts | `bun test` |
| 8 | `test(integration): verify unified VectorStore wiring and data migration` | integration tests | `bun test && bunx tsc --noEmit` |

---

## Success Criteria

### Verification Commands
```bash
bun test                    # Expected: all tests pass, 0 failures
bunx tsc --noEmit           # Expected: 0 type errors
grep -r "UserEmbeddingBuilder" src/ --include="*.ts"  # Expected: 0 matches
grep -r "createTopicPreferenceStore" src/ --include="*.ts"  # Expected: 0 matches
```

### Final Checklist
- [ ] All features score via VectorStore.search()/score()
- [ ] Sparse TopicVector system fully removed
- [ ] Cold start returns 0 (neutral) for all features
- [ ] Engagement pipeline writes to VectorStore
- [ ] CUSUM batch processing unchanged
- [ ] Intent labeling keeps LLM for reason text
- [ ] Data portability works with new format
- [ ] Existing user data migrates on upgrade
- [ ] All tests pass
- [ ] No TypeScript errors
