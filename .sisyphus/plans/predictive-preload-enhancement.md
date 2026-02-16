# Predictive Preload: Topic Preference System + Context-Aware Prediction

## TL;DR

> **Quick Summary**: Build a topic preference system with local embeddings (Transformers.js) that learns user interests from per-item engagement signals (click/dwell = positive, dismiss/bounce = negative). Wire preference scores into the LLM prediction context. Replace URL-guessing pre-summarization with real page content via background tabs.
> 
> **Deliverables**:
> - Transformers.js local embedding model integration (all-MiniLM-L6-v2, Web Worker)
> - `TopicPreferenceStore` module — IndexedDB-backed topic DB with signed weights and embedding-based similarity scoring
> - Per-visible-content-item engagement tracking with topic extraction
> - Batched preference update processor (chrome.alarms)
> - Enriched LLM prediction context with user preference scores
> - Real page content pre-summarization via background tab fetch
> - Removal of all post-hoc confidence boosting
> 
> **Estimated Effort**: XL
> **Parallel Execution**: YES - 4 waves
> **Critical Path**: Task 1 → Task 2 → Task 3 → Task 5 → Task 7 → Task 8

---

## Context

### Original Request
Three enhancements to predictive preload: user interest model in prediction context, history-based context instead of score boosting, real page fetch for summarization.

### Interview Summary (evolved significantly)
Through iterative discussion, the design evolved from simple wiring changes to a proper topic preference system:

**Key Decisions**:
- Topics are semantic tags (e.g., "AI model", "vision") with **signed weights** (+/-), not raw word frequencies
- Weights updated implicitly from engagement: click/dwell = positive, dismiss/bounce/scroll-past = negative
- **No time-based decay** — feedback mechanism IS the preference adjustment
- **Local embeddings** via Transformers.js (all-MiniLM-L6-v2, 384 dims, ~23MB) — no remote embedding API needed
- Embed on insert → cosine similarity for dedup (> 0.95 = merge) and scoring
- Unknown topic scoring: **weighted mean** of top-3 most similar = `Σ(similarity_i × weight_i) / K`
- **Per-visible-content-item** tracking, not page-level — each post/card/section tracked individually
- Topics cached per content item on visibility, used when signals fire
- Batched preference updates via `chrome.alarms` (MV3 compatible)
- New `TopicPreferenceStore` module (not extending FeedbackTracker)
- IndexedDB persistence with DB_VERSION bump to 3

**Research Findings**:
- `FeedSignalReporter` (discovery-feed) already reports `{ type: 'positive'|'negative', topics, url }` per item — proven pattern
- `content-filter/index.ts:240-252` already does per-section viewport tracking with `getBoundingClientRect`
- `SectionDimmer` works on individual sections with topics and feedback
- `ExtractionPlan.primaryLinkSelector` identifies domain-specific content elements
- `FeedbackTracker` has signed scoring with decay — but in-memory only and uses decay (we don't want decay)
- `cosineSimilarity` exported from `scorer.ts` — reusable for embedding comparison
- Current `getHistory: async () => []` means history boost was always dead code

### Metis Review
**Critical gaps addressed**:
- **DB schema migration**: DB_VERSION must bump to 3, migration handler needed
- **MV3 lifecycle**: Must use `chrome.alarms`, not `setInterval`. Persist signal buffer.
- **Embedding dimension consistency**: Store model ID alongside vectors; invalidate on model change.
- **Navigate has no positive signal**: Add positive signal emission in `onNavigate` callback.
- **Topic extraction timing**: Cache topics per content item on visibility; batch processor looks up cached topics.
- **Empty preference store**: Score defaults to 0 (neutral), not error.

---

## Work Objectives

### Core Objective
Build a topic preference system that learns user interests from per-item engagement, uses local embeddings for semantic similarity, and feeds preference scores into the LLM prediction context for smarter next-page prediction.

### Concrete Deliverables
- NEW: `src/infra/embedding/local-embedder.ts` — Transformers.js Web Worker wrapper
- NEW: `src/infra/recommendation/topic-preference-store.ts` — Topic DB with embedding-based scoring
- NEW: `src/infra/recommendation/preference-batch-processor.ts` — Batched signal → preference updates
- NEW: `src/infra/engagement/content-item-tracker.ts` — Per-item viewport tracking + topic caching
- MODIFY: `src/infra/memory/stores.ts` — New `topicPreferences` IndexedDB store, DB_VERSION 3
- MODIFY: `src/infra/storage/state-store.ts` — Accessor functions for topic preferences
- MODIFY: `src/infra/messaging/contracts.ts` — New message types
- MODIFY: `src/entrypoints/background/handlers.ts` — New handlers + batch processor setup
- MODIFY: `src/features/predictive-preload/predictor.ts` — Remove boosting, extend context
- MODIFY: `src/features/predictive-preload/index.ts` — Wire preferences + real page fetch + per-item tracking
- All corresponding `*.test.ts` files

### Definition of Done
- [ ] `bun test` → full suite passes, 0 failures
- [ ] Local embedding model loads in Web Worker and produces 384-dim vectors
- [ ] Topic preferences persist to IndexedDB and survive extension restart
- [ ] Per-item viewport tracking attributes engagement to specific content items
- [ ] Preference scores appear in LLM prediction context
- [ ] No post-hoc confidence boosting in predictor.ts
- [ ] Pre-summarizer fetches real page content via background tab
- [ ] Graceful degradation: empty preferences → neutral scores, failed fetch → URL fallback

### Must Have
- Transformers.js `all-MiniLM-L6-v2` running in Web Worker
- `TopicPreferenceStore` with: insert (embed + dedup), score (exact match or weighted mean top-3), adjust weights (positive/negative)
- Per-visible-content-item tracking with IntersectionObserver or getBoundingClientRect
- LLM-based semantic topic extraction per content item
- Topic caching per content item (keyed by item identifier)
- Batched preference updates via `chrome.alarms`
- Signal buffer persisted to `chrome.storage.local` (survives MV3 worker termination)
- Preference scores in LLM prediction prompt
- Background tab page fetch for pre-summarization
- `modelId` stored alongside embeddings (invalidation on model change)

### Must NOT Have (Guardrails)
- DO NOT modify `FeedbackTracker`, `UserEmbeddingBuilder`, or `SignalCollector`
- DO NOT modify the recommendation pipeline (`pipeline.ts`, `scorer.ts`, `candidate-gen.ts`, `filter.ts`)
- DO NOT add time-based decay — feedback is the mechanism
- DO NOT add remote `/embeddings` API support — local model only
- DO NOT add sync/cloud support for topic preferences
- DO NOT change `Prediction` output interface (`{ url, title, confidence }`)
- DO NOT change `PreSummary` output interface (`{ url, title, summary }`)
- DO NOT change the bubble UI or rendering logic
- DO NOT change `up-next-bubble.ts` or `pre-summarizer.ts` directly (only change dep wiring in `index.ts`)
- DO NOT store dense embedding vectors in the existing `embeddings` IndexedDB store (different data model)

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
> ALL verification is executed by the agent using tools. No exceptions.

### Test Decision
- **Infrastructure exists**: YES (Bun test)
- **Automated tests**: TDD (tests first, then implementation)
- **Framework**: `bun test`
- **Test location**: Co-located as `*.test.ts`

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Foundation — Start Immediately):
├── Task 1: Transformers.js local embedder (Web Worker wrapper + tests)
└── Task 2: IndexedDB schema + TopicPreferenceStore (data layer + tests)

Wave 2 (After Wave 1):
├── Task 3: TopicPreferenceStore scoring logic (embed-based dedup + weighted mean + tests)
└── Task 4: Content item tracker (per-item viewport + topic cache + tests)

Wave 3 (After Wave 2):
├── Task 5: Batch preference processor (signal → topic → weight update + tests)
├── Task 6: Predictor simplification (remove boosting, extend context + tests)
└── Task 7: Message types + background handlers (contracts + wiring + tests)

Wave 4 (After Wave 3):
└── Task 8: Integration wiring + real page fetch (index.ts orchestration + full regression)
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 3 | 2 |
| 2 | None | 3, 5 | 1 |
| 3 | 1, 2 | 5, 7 | 4 |
| 4 | None (conceptually) | 8 | 3 |
| 5 | 2, 3 | 8 | 6, 7 |
| 6 | None | 8 | 5, 7 |
| 7 | 3 | 8 | 5, 6 |
| 8 | 5, 6, 7, 4 | None | None (final) |

---

## TODOs

- [ ] 1. Transformers.js local embedding model integration

  **What to do**:

  Create `src/infra/embedding/local-embedder.ts` — a wrapper that loads `all-MiniLM-L6-v2` in a Web Worker and exposes an `embed(texts: string[]) → Promise<number[][]>` function.

  **1a. Create embedder module with dependency-injected deps:**
  ```typescript
  export interface EmbedderDeps {
    loadModel: () => Promise<EmbeddingPipeline>;  // Allows test mocking
  }
  
  export interface LocalEmbedder {
    embed(texts: string[]): Promise<number[][]>;
    isReady(): boolean;
    initialize(): Promise<void>;
  }
  ```

  - Lazy-loads the model on first `initialize()` call
  - Batch embedding: accepts `string[]`, returns `number[][]` (one 384-dim vector per input)
  - Returns normalized vectors (unit length) for consistent cosine similarity
  - Caches the pipeline instance after first load
  - `isReady()` returns whether model is loaded

  **1b. Create Web Worker setup:**
  - Worker file that loads `@xenova/transformers` (Transformers.js)
  - Pipeline: `pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')`
  - Post-processes: mean pooling + L2 normalization to get 384-dim unit vectors
  - Worker communicates via `postMessage`/`onmessage`

  **1c. Write tests FIRST (TDD):**
  - `src/infra/embedding/local-embedder.test.ts`
  - Test: `embed(['hello'])` returns array with one 384-dim vector
  - Test: `embed(['a', 'b'])` returns 2 vectors
  - Test: vectors are normalized (magnitude ≈ 1.0)
  - Test: `isReady()` returns false before init, true after
  - Test: similar texts produce high cosine similarity
  - Test: dissimilar texts produce low cosine similarity
  - Tests can mock the model pipeline for unit testing

  **Must NOT do**:
  - Do NOT add Transformers.js as a regular dependency — it should be loaded dynamically in the Worker
  - Do NOT block the main thread with model loading
  - Do NOT expose the raw pipeline — only the `embed` interface

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: New module with Web Worker setup and third-party library integration
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 2)
  - **Blocks**: Task 3
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/infra/llm/client.ts:48-217` — `OpenAiCompatibleClient` dep injection pattern and async method structure
  - `src/infra/llm/client.ts:42-46` — `validateLlmConfig` pattern for validation

  **External References**:
  - Transformers.js docs: `https://huggingface.co/docs/transformers.js` — Pipeline API, feature-extraction task
  - Model: `Xenova/all-MiniLM-L6-v2` on Hugging Face — 384-dim sentence embeddings

  **Acceptance Criteria**:
  - [ ] `src/infra/embedding/local-embedder.ts` created with `LocalEmbedder` interface
  - [ ] `src/infra/embedding/local-embedder.test.ts` created
  - [ ] `embed(['text'])` returns `number[][]` with 384-dim vectors
  - [ ] Vectors are L2-normalized
  - [ ] Model loads lazily (not at import time)
  - [ ] `bun test src/infra/embedding/local-embedder.test.ts` → PASS

  **Agent-Executed QA Scenarios:**
  ```
  Scenario: Embedder unit tests pass
    Tool: Bash
    Steps:
      1. Run: bun test src/infra/embedding/local-embedder.test.ts
      2. Assert: exit code 0
    Expected Result: All embedder tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(embedding): add Transformers.js local embedder with Web Worker`
  - Files: `src/infra/embedding/local-embedder.ts`, `src/infra/embedding/local-embedder.test.ts`, worker file
  - Pre-commit: `bun test src/infra/embedding/`

---

- [ ] 2. IndexedDB schema + TopicPreferenceStore data layer

  **What to do**:

  **2a. Add `topicPreferences` store to IndexedDB schema:**

  In `src/infra/memory/stores.ts`:
  - Bump `DB_VERSION` from 2 to 3
  - Add `TopicPreferenceRecord` type:
    ```typescript
    interface TopicPreferenceRecord {
      topic: string;           // canonical topic name
      weight: number;          // signed: positive = interested, negative = disinterested
      embedding: number[];     // 384-dim vector from local embedder
      modelId: string;         // e.g., 'all-MiniLM-L6-v2' — for invalidation on model change
      updatedAt: number;
    }
    ```
  - Register `topicPreferences` store with index on `topic` (unique)

  In `src/infra/memory/db.ts`:
  - Add v3 migration in `openDatabase` upgrade handler: create `topicPreferences` object store if not exists
  - Existing stores must survive upgrade (pattern: `if (!db.objectStoreNames.contains(...))`)

  **2b. Add state-store accessor functions:**

  In `src/infra/storage/state-store.ts`:
  ```typescript
  export async function getAllTopicPreferences(): Promise<TopicPreferenceRecord[]> { ... }
  export async function getTopicPreference(topic: string): Promise<TopicPreferenceRecord | undefined> { ... }
  export async function putTopicPreference(record: TopicPreferenceRecord): Promise<void> { ... }
  export async function deleteTopicPreference(topic: string): Promise<void> { ... }
  export async function clearTopicPreferences(): Promise<void> { ... }
  ```

  **2c. Write tests FIRST (TDD):**
  - DB migration test: open v2 DB → upgrade to v3 → verify existing stores intact + new store created
  - CRUD tests: put, get, getAll, delete, clear
  - Verify `updatedAt` is set on write

  **Must NOT do**:
  - Do NOT modify existing store schemas
  - Do NOT store embeddings in the existing `embeddings` store (different data model)
  - Do NOT use `safePut` fallback for topic preferences (they must be in IndexedDB for query performance)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Adding a store to existing schema following established patterns
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 1)
  - **Blocks**: Tasks 3, 5
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/infra/memory/stores.ts:70-127` — Existing store type definitions and schema
  - `src/infra/memory/db.ts` — `openDatabase` with upgrade handler pattern
  - `src/infra/storage/state-store.ts:270-302` — `getRecentHistory()`, `getUserEmbedding()` accessor patterns
  - `src/infra/storage/state-store.ts:244` — `safePut` usage for writes

  **Test References**:
  - `src/infra/storage/state-store.test.ts:167-196` — IndexedDB CRUD test patterns
  - `src/infra/storage/state-store.test.ts:242-268` — Embedding store test patterns

  **Acceptance Criteria**:
  - [ ] `DB_VERSION` incremented to 3 in `stores.ts`
  - [ ] `TopicPreferenceRecord` type defined with topic, weight, embedding, modelId, updatedAt
  - [ ] `topicPreferences` store created in v3 migration
  - [ ] Existing stores survive v2→v3 upgrade
  - [ ] All CRUD accessor functions work
  - [ ] `bun test src/infra/memory/` → PASS
  - [ ] `bun test src/infra/storage/state-store.test.ts` → PASS

  **Agent-Executed QA Scenarios:**
  ```
  Scenario: DB migration and CRUD tests pass
    Tool: Bash
    Steps:
      1. Run: bun test src/infra/memory/ && bun test src/infra/storage/state-store.test.ts
      2. Assert: exit code 0
    Expected Result: All storage tests pass including new topic preference tests
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(storage): add topicPreferences IndexedDB store with DB_VERSION 3 migration`
  - Files: `src/infra/memory/stores.ts`, `src/infra/memory/db.ts`, `src/infra/storage/state-store.ts`, test files
  - Pre-commit: `bun test src/infra/memory/ && bun test src/infra/storage/state-store.test.ts`

---

- [ ] 3. TopicPreferenceStore scoring and dedup logic

  **What to do**:

  Create `src/infra/recommendation/topic-preference-store.ts` — pure logic module for topic preference operations.

  **3a. Define the store interface:**
  ```typescript
  export interface TopicPreferenceStoreDeps {
    embed: (texts: string[]) => Promise<number[][]>;
    loadAll: () => Promise<TopicPreferenceRecord[]>;
    save: (record: TopicPreferenceRecord) => Promise<void>;
    remove: (topic: string) => Promise<void>;
  }
  ```

  **3b. Implement core operations:**

  - **`insert(topic: string, weight: number)`**:
    1. Embed the topic string → 384-dim vector
    2. Load all existing preferences
    3. Compute cosine similarity between new embedding and each existing embedding
    4. If max similarity > 0.95 → merge: update existing topic's weight (add the new weight)
    5. If max similarity ≤ 0.95 → create new entry with the embedding
    6. Save to IndexedDB

  - **`adjustWeight(topic: string, delta: number)`**:
    1. Find exact topic match
    2. If found: add delta to weight, save
    3. If not found: insert with delta as initial weight

  - **`score(topics: string[])`** → `number`:
    1. For each input topic:
       - If exact match in store → use that record's weight directly
       - If no exact match → embed the topic → find top-3 most similar stored topics by cosine similarity → weighted mean: `Σ(similarity_i × weight_i) / K`
    2. Sum individual topic scores → total score for the candidate

  - **`getPreferenceProfile()`** → `Record<string, number>`:
    Return all topic → weight pairs for inclusion in LLM context

  - **`invalidateOnModelChange(currentModelId: string)`**:
    Check stored `modelId` against current. If different, clear all embeddings (topics + weights preserved, embeddings re-computed on next access).

  **3c. Implement cosine similarity for dense vectors:**
  ```typescript
  function denseCosineSimilarity(a: number[], b: number[]): number {
    // Standard dot product / (norm_a * norm_b)
    // If vectors are pre-normalized (unit length from embedder), just dot product
  }
  ```
  Note: This is different from `scorer.ts:cosineSimilarity` which works on sparse `Record<string, number>`. This one operates on dense `number[]` arrays.

  **3d. Write tests FIRST (TDD):**
  - Test: `insert('AI model', +1.0)` creates entry with embedding
  - Test: `insert('artificial intelligence', +0.5)` when 'AI model' exists and similarity > 0.95 → merges (weight becomes +1.5)
  - Test: `insert('cooking', +0.3)` when 'AI model' exists and similarity < 0.95 → new entry
  - Test: `score(['AI model'])` with exact match → returns weight directly
  - Test: `score(['ML'])` with no exact match but 'AI model' nearby → returns weighted mean of top-3
  - Test: `score(['ML'])` with empty store → returns 0
  - Test: `adjustWeight('AI model', -0.5)` changes weight from +1.0 to +0.5
  - Test: `adjustWeight('new topic', +0.3)` inserts if not found
  - Test: `getPreferenceProfile()` returns all topics with weights
  - Test: `invalidateOnModelChange` clears embeddings when model differs

  **Must NOT do**:
  - Do NOT put scheduling/timer logic inside this module — it's pure storage + scoring
  - Do NOT import directly from `scorer.ts` for cosine similarity — dense vectors need a separate function
  - Do NOT modify FeedbackTracker

  **Recommended Agent Profile**:
  - **Category**: `ultrabrain`
    - Reason: Core algorithm implementation with embedding math, dedup logic, and multi-path scoring
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Task 4)
  - **Blocks**: Tasks 5, 7
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/feedback-tracker.ts:1-39` — Signed topic scoring pattern (conceptual reference, NOT to extend)
  - `src/infra/recommendation/scorer.ts:31-45` — Sparse cosine similarity (reference for dense version)
  - `src/infra/recommendation/candidate-gen.ts:58-146` — Dep injection + async operations pattern

  **API/Type References**:
  - `src/infra/memory/stores.ts` — `TopicPreferenceRecord` type (from Task 2)
  - `src/infra/embedding/local-embedder.ts` — `embed()` function signature (from Task 1)

  **Acceptance Criteria**:
  - [ ] `TopicPreferenceStore` created with `insert`, `adjustWeight`, `score`, `getPreferenceProfile`, `invalidateOnModelChange`
  - [ ] Dedup: cosine similarity > 0.95 merges into existing topic
  - [ ] Scoring: exact match → full weight; unknown → weighted mean top-3 = Σ(sim_i × w_i) / K
  - [ ] Empty store → score returns 0
  - [ ] All operations persist to IndexedDB via deps
  - [ ] `bun test src/infra/recommendation/topic-preference-store.test.ts` → PASS

  **Agent-Executed QA Scenarios:**
  ```
  Scenario: Topic preference store tests pass
    Tool: Bash
    Steps:
      1. Run: bun test src/infra/recommendation/topic-preference-store.test.ts
      2. Assert: exit code 0
    Expected Result: All scoring, dedup, and persistence tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(recommendation): add TopicPreferenceStore with embedding-based scoring and dedup`
  - Files: `src/infra/recommendation/topic-preference-store.ts`, test file
  - Pre-commit: `bun test src/infra/recommendation/topic-preference-store.test.ts`

---

- [ ] 4. Per-visible-content-item engagement tracker

  **What to do**:

  Create `src/infra/engagement/content-item-tracker.ts` — tracks which content items are visible in the viewport and caches their extracted topics.

  **4a. Define tracker interface:**
  ```typescript
  export interface ContentItem {
    id: string;           // unique identifier (generated from element position or data attribute)
    element: HTMLElement;
    text: string;         // extracted text content
    topics: string[];     // LLM-extracted semantic topics (cached)
    url?: string;         // if the item is/contains a link
  }

  export interface ContentItemTrackerDeps {
    extractTopics: (text: string) => Promise<string[]>;  // LLM topic extraction
    onPositiveEngagement: (item: ContentItem) => void;
    onNegativeEngagement: (item: ContentItem) => void;
    getContentItemSelector: () => string | null;  // from ExtractionPlan
  }
  ```

  **4b. Implement visibility tracking:**
  - Use `IntersectionObserver` (preferred) or `getBoundingClientRect` polling (fallback) to detect which content items enter/leave the viewport
  - Track dwell time per item: start timer when item enters viewport, stop when it leaves
  - Thresholds: visible > 3 seconds → positive engagement; visible < 1 second (scroll-past) → negative engagement
  - Click on item → positive engagement
  - Follow `FeedSignalReporter` pattern from discovery-feed

  **4c. Implement topic caching:**
  - On first visibility of a content item → extract its text → call `extractTopics(text)` → cache topics on the `ContentItem`
  - Subsequent visibility events use cached topics
  - Cache keyed by item `id`

  **4d. Content item identification:**
  - If `ExtractionPlan` has a content item selector → use it to find items via `document.querySelectorAll`
  - If no plan → fall back to semantic section detection: `article`, `[role="article"]`, `.post`, `.card`, or similar common patterns
  - Generate stable `id` per item (hash of text content or DOM position)

  **4e. Write tests FIRST (TDD):**
  - Test: items matching selector are tracked
  - Test: item visible > 3s → `onPositiveEngagement` called with topics
  - Test: item visible < 1s → `onNegativeEngagement` called with topics
  - Test: click on item → `onPositiveEngagement` called
  - Test: topics extracted on first visibility, cached for subsequent
  - Test: fallback selectors used when no ExtractionPlan

  **Must NOT do**:
  - Do NOT modify `SignalCollector` — this is a new parallel tracking system
  - Do NOT modify `ExtractionPlan` interface yet — read existing `primaryLinkSelector` or add `contentItemSelector` via extension
  - Do NOT block page rendering with topic extraction (must be async)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: DOM observation, IntersectionObserver, async topic extraction, per-item state management
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Task 3)
  - **Blocks**: Task 8
  - **Blocked By**: None (conceptually independent, but better after Wave 1 for topic extraction dep)

  **References**:

  **Pattern References**:
  - `src/features/discovery-feed/feed-signals.ts:14-36` — Per-item signal reporting pattern (`reportClick`, `reportScrollPast`)
  - `src/features/content-filter/index.ts:240-252` — Viewport section tracking with `getBoundingClientRect`
  - `src/features/content-filter/section-dimmer.ts:11-34` — Per-section state management with sectionId
  - `src/features/content-filter/index.ts:254-280` — Per-section click handler + signal reporting

  **API/Type References**:
  - `src/infra/messaging/contracts.ts:61-69` — `ExtractionPlan` interface with `primaryLinkSelector`

  **Acceptance Criteria**:
  - [ ] `ContentItemTracker` tracks items matching selector
  - [ ] Items visible > 3s trigger positive engagement with topics
  - [ ] Items visible < 1s trigger negative engagement with topics
  - [ ] Click triggers positive engagement
  - [ ] Topics extracted once per item, cached for reuse
  - [ ] Fallback selectors work when no ExtractionPlan
  - [ ] `bun test src/infra/engagement/content-item-tracker.test.ts` → PASS

  **Agent-Executed QA Scenarios:**
  ```
  Scenario: Content item tracker tests pass
    Tool: Bash
    Steps:
      1. Run: bun test src/infra/engagement/content-item-tracker.test.ts
      2. Assert: exit code 0
    Expected Result: All viewport tracking and topic caching tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(engagement): add per-visible-content-item tracker with topic extraction`
  - Files: `src/infra/engagement/content-item-tracker.ts`, test file
  - Pre-commit: `bun test src/infra/engagement/`

---

- [ ] 5. Batch preference processor

  **What to do**:

  Create `src/infra/recommendation/preference-batch-processor.ts` — collects engagement events, batches them, and updates `TopicPreferenceStore` periodically.

  **5a. Define processor interface:**
  ```typescript
  export interface PreferenceBatchDeps {
    topicStore: TopicPreferenceStore;
    getBufferedEvents: () => Promise<EngagementEvent[]>;
    clearBuffer: () => Promise<void>;
    persistBuffer: (events: EngagementEvent[]) => Promise<void>;  // chrome.storage.local for MV3 survival
  }

  export interface EngagementEvent {
    type: 'positive' | 'negative';
    topics: string[];
    url: string;
    timestamp: number;
  }
  ```

  **5b. Implement batch processing:**
  - `buffer(event: EngagementEvent)`: Add to in-memory buffer + persist to `chrome.storage.local`
  - `process()`: Load buffered events → for each event:
    - For each topic in the event:
      - If `type === 'positive'`: call `topicStore.adjustWeight(topic, +1.0)`
      - If `type === 'negative'`: call `topicStore.adjustWeight(topic, -1.0)`
    - Clear buffer after successful processing
  - `setupAlarm()`: Register `chrome.alarms` with interval (e.g., 5 minutes)
  - Handle partial failures: if processing fails mid-batch, persist remaining events

  **5c. MV3 service worker survival:**
  - Buffer persisted to `chrome.storage.local` (not just in-memory)
  - On alarm fire: load buffer from storage → process → clear
  - On `chrome.runtime.onInstalled` / `onStartup`: restore buffer and schedule alarm

  **5d. Write tests FIRST (TDD):**
  - Test: `buffer(event)` adds to buffer
  - Test: `process()` calls `adjustWeight` for each topic in each event
  - Test: positive event → `adjustWeight(topic, +1.0)`
  - Test: negative event → `adjustWeight(topic, -1.0)`
  - Test: buffer cleared after successful processing
  - Test: buffer survives simulated worker restart (persisted to storage)
  - Test: partial failure leaves remaining events in buffer

  **Must NOT do**:
  - Do NOT use `setInterval` — must use `chrome.alarms` (MV3)
  - Do NOT put scheduling logic inside `TopicPreferenceStore`
  - Do NOT process events synchronously on arrival — always batch

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Straightforward batch processing with known patterns
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 6, 7)
  - **Blocks**: Task 8
  - **Blocked By**: Tasks 2, 3

  **References**:

  **Pattern References**:
  - `src/entrypoints/background/index.ts:10-215` — Alarm setup and handler pattern (temporal routines use chrome.alarms)
  - `src/features/discovery-feed/feed-signals.ts:14-36` — Event reporting pattern to follow

  **API/Type References**:
  - `src/infra/recommendation/topic-preference-store.ts` — `adjustWeight` method (from Task 3)

  **Acceptance Criteria**:
  - [ ] Buffer persists to `chrome.storage.local`
  - [ ] `process()` updates topic weights correctly (positive → +1, negative → -1)
  - [ ] Buffer cleared after successful processing
  - [ ] Survives simulated service worker restart
  - [ ] `bun test src/infra/recommendation/preference-batch-processor.test.ts` → PASS

  **Agent-Executed QA Scenarios:**
  ```
  Scenario: Batch processor tests pass
    Tool: Bash
    Steps:
      1. Run: bun test src/infra/recommendation/preference-batch-processor.test.ts
      2. Assert: exit code 0
    Expected Result: All batching, processing, and persistence tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(recommendation): add preference batch processor with chrome.alarms and MV3 persistence`
  - Files: `src/infra/recommendation/preference-batch-processor.ts`, test file
  - Pre-commit: `bun test src/infra/recommendation/preference-batch-processor.test.ts`

---

- [ ] 6. Simplify Predictor: remove boosting, extend PredictionContext

  **What to do**:

  Same as original plan Task 2 — simplify `Predictor` class:

  - Extend `PredictionContext` with `topicPreferences?: Record<string, number>`
  - Remove `getHistory` from `PredictorDeps` entirely
  - Remove ALL post-hoc boosting (+0.05 link, +0.02 history)
  - Simplified `predict()`: filter current URL → dedup → clamp [0,1] → sort → cap at 3

  **Write tests FIRST (TDD).** Full details in original plan Task 2 description.

  **Recommended Agent Profile**:
  - **Category**: `quick`
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 5, 7)
  - **Blocks**: Task 8
  - **Blocked By**: None

  **References**:
  - `src/features/predictive-preload/predictor.ts:1-63` — Full current implementation
  - `src/features/predictive-preload/predictive-preload.test.ts:27-121` — Current Predictor test suite

  **Acceptance Criteria**:
  - [ ] `PredictionContext` has `topicPreferences?` field
  - [ ] `PredictorDeps` has NO `getHistory`
  - [ ] ZERO boosting logic in `predict()`
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → PASS (Predictor tests)
  - [ ] `grep -n "boostedConfidence\|outgoingUrls\|historyUrls\|0\.05\|0\.02" src/features/predictive-preload/predictor.ts` → no matches

  **Commit**: YES
  - Message: `refactor(predictive-preload): simplify Predictor, remove boosting, add topicPreferences to context`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts`

---

- [ ] 7. Message types + background handlers

  **What to do**:

  **7a. Add message types to `contracts.ts` ProtocolMap:**
  ```typescript
  getTopicPreferences(): Record<string, number>;
  scoreTopics(data: { topics: string[] }): number;
  bufferEngagementEvent(data: { type: 'positive' | 'negative'; topics: string[]; url: string }): void;
  fetchPageViaTab(data: { url: string }): { content: string } | null;
  ```

  **7b. Register handlers in `handlers.ts`:**
  - `getTopicPreferences` → calls `topicPreferenceStore.getPreferenceProfile()`
  - `scoreTopics` → calls `topicPreferenceStore.score(data.topics)`
  - `bufferEngagementEvent` → calls `batchProcessor.buffer(event)`
  - `fetchPageViaTab` → open bg tab → wait for load (10s timeout) → executeScript → extract innerText → truncate 8000 chars → close tab in finally block → return content

  **7c. Initialize batch processor + alarm in background/index.ts:**
  - Create `TopicPreferenceStore` with deps wired to state-store + local embedder
  - Create `PreferenceBatchProcessor` with deps wired to store + chrome.storage.local
  - Register `chrome.alarms` listener for batch processing
  - Restore signal buffer on startup

  **7d. Write tests FIRST (TDD).**

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 5, 6)
  - **Blocks**: Task 8
  - **Blocked By**: Task 3

  **References**:
  - `src/entrypoints/background/handlers.ts:700-706` — `openBackgroundTab` handler (URL validation + tab create)
  - `src/entrypoints/background/handlers.ts:875-900` — `fetchPageContent` (script execution pattern)
  - `src/entrypoints/background/handlers.ts:91-96` — `MessageRegistrar` type

  **Acceptance Criteria**:
  - [ ] All 4 message types added to ProtocolMap
  - [ ] Handlers registered and functional
  - [ ] `fetchPageViaTab` creates/closes tab in finally block, 10s timeout, URL validation
  - [ ] Batch processor initialized with alarm in background/index.ts
  - [ ] `bun test src/entrypoints/background/handlers.test.ts` → PASS

  **Commit**: YES
  - Message: `feat(predictive-preload): add topic preference and page fetch message types and handlers`
  - Pre-commit: `bun test src/entrypoints/background/handlers.test.ts`

---

- [ ] 8. Integration wiring + real page fetch + full regression

  **What to do**:

  Wire everything together in `src/features/predictive-preload/index.ts`:

  **8a. Wire enriched prediction context:**
  - In `initialize()`: call `sendMessage('getTopicPreferences')` to get preference profile
  - Include in `PredictionContext.topicPreferences`
  - Update LLM system prompt to mention user preferences
  - Update user message JSON to include `topicPreferences` field
  - Graceful degradation: if preferences call fails, proceed without

  **8b. Wire per-item engagement tracking:**
  - In `mount()`: create `ContentItemTracker` with deps:
    - `extractTopics`: via `sendMessage('requestCompletion', ...)` (LLM extraction)
    - `onPositiveEngagement`: `sendMessage('bufferEngagementEvent', { type: 'positive', ... })`
    - `onNegativeEngagement`: `sendMessage('bufferEngagementEvent', { type: 'negative', ... })`
    - `getContentItemSelector`: from `activePlan?.primaryLinkSelector` or null
  - In `unmount()`: disconnect tracker observer

  **8c. Wire real page fetch for pre-summarization:**
  - Change `fetchAndExtract` dep to call `sendMessage('fetchPageViaTab', { url })`
  - Change `llmSummarize` to summarize real content (with URL fallback if fetch fails)

  **8d. Add positive signal on "Open Up Next" navigate:**
  - In `onNavigate` callback: emit `sendMessage('bufferEngagementEvent', { type: 'positive', topics, url })`

  **8e. Remove `getHistory: async () => []` from Predictor construction.**

  **8f. Run full regression:**
  ```bash
  bun test src/features/predictive-preload/
  bun test src/entrypoints/background/handlers.test.ts
  bun test src/infra/recommendation/
  bun test src/infra/embedding/
  bun test src/infra/engagement/
  bun test src/infra/memory/
  bun test src/infra/messaging/
  ```

  **Must NOT do**:
  - Do NOT change `up-next-bubble.ts` or `pre-summarizer.ts` directly
  - Do NOT change bubble UI styling or behavior

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Complex integration wiring across multiple new systems
  - **Skills**: [`git-master`]

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 4 (sequential — final task)
  - **Blocks**: None
  - **Blocked By**: Tasks 4, 5, 6, 7

  **References**:
  - `src/features/predictive-preload/index.ts:141-293` — Full current module (primary modification target)
  - `src/features/predictive-preload/predictive-preload.test.ts:327-569` — Mount/unmount integration tests

  **Acceptance Criteria**:
  - [ ] Preference scores included in LLM prediction context
  - [ ] Per-item engagement tracking active on whitelisted pages
  - [ ] "Open Up Next" emits positive engagement event
  - [ ] Dismiss emits negative engagement event
  - [ ] `fetchPageViaTab` used for pre-summarization with URL fallback
  - [ ] `getHistory: async () => []` removed
  - [ ] `bun test` → full suite passes, 0 failures
  - [ ] `grep -rn "boostedConfidence\|getHistory.*\[\]" src/features/predictive-preload/` → no matches

  **Agent-Executed QA Scenarios:**
  ```
  Scenario: Full test suite passes
    Tool: Bash
    Steps:
      1. Run: bun test
      2. Assert: exit code 0, 0 failures
    Expected Result: Complete project test suite green
    Evidence: Terminal output captured

  Scenario: No boost logic or stub history remains
    Tool: Bash
    Steps:
      1. Run: grep -rn "boostedConfidence\|getHistory.*async.*\[\]" src/features/predictive-preload/
      2. Assert: exit code 1 (no matches)
    Expected Result: All legacy code removed
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(predictive-preload): wire topic preferences, per-item tracking, and real page fetch`
  - Pre-commit: `bun test`

---

## Commit Strategy

| After Task | Message | Verification |
|------------|---------|--------------|
| 1 | `feat(embedding): add Transformers.js local embedder with Web Worker` | `bun test src/infra/embedding/` |
| 2 | `feat(storage): add topicPreferences IndexedDB store with DB_VERSION 3 migration` | `bun test src/infra/memory/ && bun test src/infra/storage/` |
| 3 | `feat(recommendation): add TopicPreferenceStore with embedding-based scoring and dedup` | `bun test src/infra/recommendation/topic-preference-store.test.ts` |
| 4 | `feat(engagement): add per-visible-content-item tracker with topic extraction` | `bun test src/infra/engagement/` |
| 5 | `feat(recommendation): add preference batch processor with chrome.alarms` | `bun test src/infra/recommendation/preference-batch-processor.test.ts` |
| 6 | `refactor(predictive-preload): simplify Predictor, remove boosting` | `bun test src/features/predictive-preload/` |
| 7 | `feat(predictive-preload): add topic preference and page fetch message types` | `bun test src/entrypoints/background/handlers.test.ts` |
| 8 | `feat(predictive-preload): wire topic preferences, per-item tracking, and real page fetch` | `bun test` |

---

## Success Criteria

### Verification Commands
```bash
bun test                                          # Full suite: 0 failures
bun test src/infra/embedding/                     # Local embedder
bun test src/infra/recommendation/                # Topic preference store + batch processor
bun test src/infra/engagement/                    # Content item tracker
bun test src/infra/memory/                        # DB migration
bun test src/features/predictive-preload/         # Predictor + integration
bun test src/entrypoints/background/handlers.test.ts  # Message handlers

# Structural verification
grep -rn "boostedConfidence\|outgoingUrls\.has\|historyUrls\.has" src/features/predictive-preload/predictor.ts
# Expected: no matches
```

### Final Checklist
- [ ] Transformers.js model loads in Web Worker, produces 384-dim vectors
- [ ] Topic preferences persist to IndexedDB, survive extension restart
- [ ] Dedup merges topics with embedding similarity > 0.95
- [ ] Scoring uses weighted mean top-3 for unknown topics: Σ(sim_i × w_i) / K
- [ ] No time-based decay in preference system
- [ ] Per-visible-content-item tracking active on whitelisted pages
- [ ] Engagement events buffered and batch-processed via chrome.alarms
- [ ] Signal buffer persisted to chrome.storage.local (MV3 survival)
- [ ] Preference profile included in LLM prediction context
- [ ] All post-hoc confidence boosting removed from predictor
- [ ] Pre-summarizer fetches real page content via background tab
- [ ] Fallback to URL-based summary when page fetch fails
- [ ] Background tab always cleaned up in finally block
- [ ] Navigate → positive engagement event, Dismiss → negative
- [ ] Model change detection: stored modelId compared, embeddings invalidated if different
- [ ] Full test suite passes with 0 failures
