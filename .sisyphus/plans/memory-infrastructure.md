# Memory Infrastructure: Replace UserEmbedding with Retain/Recall/Reflect

## TL;DR

> **Quick Summary**: Replace the fragmented user profiling system (TopicVector, FeedbackTracker, TemporalPatternDetector, ToneProfiler) with a unified Memory infrastructure using a Retain/Recall/Reflect pattern backed by IndexedDB. Memory becomes the single source of truth for all user state, consumed by all 6 features.
> 
> **Deliverables**:
> - `src/infra/memory/` module — MemoryStore, Retain, Recall, Reflect
> - IndexedDB storage layer with test mock infrastructure
> - Shared similarity utilities extracted from duplicated code
> - All 6 features rewired to consume memories instead of raw TopicVector
> - One-shot migration from chrome.storage.local to IndexedDB
> - Zero regressions across ~200+ existing tests
> 
> **Estimated Effort**: Large
> **Parallel Execution**: YES — 4 waves
> **Critical Path**: Task 1 → Task 3 → Task 4 → Task 5 → Task 6 → Task 9 → Task 12

---

## Context

### Original Request
Research memory infrastructure approaches (OpenClaw, Mem0, Zep, MemGPT, LangChain) and recommend one for the extension's recommendation system. The goal: store condensed user state as "memories" for rapid retrieval without the full signal history.

### Interview Summary
**Key Discussions**:
- Researched 6 memory approaches. Selected OpenClaw v2's Retain/Recall/Reflect pattern adapted for Chrome extension constraints.
- Mem0/Zep rejected: require external infrastructure (poor fit for browser extension privacy/locality).
- OpenClaw Markdown rejected: requires filesystem access unavailable in extensions.
- Priority order: (a) recommendation quality > (b) LLM cost reduction > (c) user-facing features.
- All 6 features wired simultaneously via shared MemoryStore infra.
- UserEmbedding replaced entirely (not layered on top).
- Memory extraction piggybacks on existing LLM calls (zero additional API cost).

**Research Findings**:
- Current TopicVector (Record<string, number>) used by 7 files across the codebase.
- FeedbackTracker is dead code in production (class tested but never instantiated).
- UserEmbeddingBuilder.refresh() is NOT wired in production — the `embedding-refresh` job type exists but has no handler.
- ToneProfiler storage is completely stubbed (loadProfile returns undefined, saveProfile is no-op).
- Pipeline code is duplicated in `handlers.ts` AND `offscreen/main.ts` — both must be updated.
- `topicsToVector` helper is duplicated THREE times (scorer.ts, candidate-gen.ts, attention-score.ts).
- IndexedDB is completely new to codebase — no existing usage or mock.
- `cosineSimilarity` is a tested behavioral contract (exact values asserted in engine.test.ts).

### Metis Review
**Identified Gaps (addressed)**:
- Migration strategy for existing `local:userEmbedding` data → one-shot migration on first load
- IndexedDB schema versioning → `onupgradeneeded` handler from day one
- Storage cap to prevent disk bloat → 50MB / 10,000 records enforced by Reflect
- Offscreen document IndexedDB access → route through offscreen (has full DOM/IndexedDB API)
- Sparse vs dense embeddings → start with sparse TopicVector, optional dense field for future
- Token budget for memory injection → cap at 500 tokens per injection
- cosineSimilarity extraction → move to shared utility, re-export for backward compat
- Checkpoint compatibility → clear old checkpoints during migration
- Pipeline duplication → acknowledge, update BOTH sites, but don't refactor the duplication itself
- topicsToVector triplication → consolidate during utility extraction step

---

## Work Objectives

### Core Objective
Build a unified Memory infrastructure that replaces fragmented user state (TopicVector, feedback scores, temporal patterns, tone profiles) with structured memory records. Each memory has topics, confidence, scope, and timestamps. The Retain/Recall/Reflect cycle maintains memories automatically through existing LLM call piggyback and periodic chrome.alarm jobs.

### Concrete Deliverables
- `src/infra/memory/types.ts` — MemoryRecord, MemoryQuery, MemoryDeps interfaces
- `src/infra/memory/similarity.ts` — cosineSimilarity + topicsToVector (extracted, single source of truth)
- `src/infra/memory/memory-store.ts` — IndexedDB-backed CRUD with schema versioning
- `src/infra/memory/retain.ts` — Extract memories from existing LLM response parsing
- `src/infra/memory/recall.ts` — Semantic query over memories with scope/confidence filters
- `src/infra/memory/reflect.ts` — Periodic maintenance: decay, merge, compact, cap enforcement
- `src/infra/memory/migration.ts` — One-shot data migration from chrome.storage.local → IndexedDB
- `src/test-utils/indexeddb-mock.ts` — Test infrastructure for IndexedDB
- Updated deps injection in all 6 features + both pipeline sites (handlers.ts, offscreen/main.ts)

### Definition of Done
- [ ] `bun test` passes with zero regressions (baseline count preserved)
- [ ] All existing recommendation/feature tests pass WITHOUT modification
- [ ] New memory module has >90% coverage via co-located test files
- [ ] MemoryStore round-trips data correctly (write → read → verify)
- [ ] Retain extracts memories from LLM scoring responses WITHOUT additional LLM calls
- [ ] Recall returns relevant memories ranked by cosine similarity
- [ ] Reflect decays confidence with 30-day half-life (matching existing FeedbackTracker behavior)
- [ ] Migration successfully converts existing TopicVector and feedback scores to memory records
- [ ] All 6 features consume memories through the recall interface

### Must Have
- Backward-compatible `cosineSimilarity` function (exact same algorithm, just relocated)
- Scoring weights preserved: `0.3 * relevance + 0.2 * recency + 0.2 * engagement + 0.3 * llm`
- Temporal detection thresholds preserved: `MIN_OCCURRENCES=5`, `MIN_CONFIDENCE=0.7`, `SLOT_SIZE_HOURS=2`
- Feedback decay preserved: 30-day half-life
- EMA alpha preserved: `DEFAULT_ALPHA=0.3`
- IndexedDB schema versioning with `onupgradeneeded`
- Storage cap: max 50MB or 10,000 records
- Token budget: max 500 tokens of memory context per LLM injection
- Checkpoint/resume for Reflect cycle (service worker can die mid-process)

### Must NOT Have (Guardrails)
- **NO external services** (Mem0, Zep, cloud APIs)
- **NO additional LLM calls** in Retain or Recall paths — extraction is parsing only
- **NO dense embedding model** in v1 — use sparse TopicVector cosine similarity only
- **NO UI work** — no memory viewer, no settings changes, no debug panel additions
- **NO modification of existing test files** — new behavior gets new tests
- **NO changes to scoring weights** (`0.3, 0.2, 0.2, 0.3`) or detection thresholds
- **NO changes to ProtocolMap** in `contracts.ts` — messaging stays the same
- **NO "smart extraction"** requiring separate LLM reasoning — parse structured JSON only
- **NO "semantic search" beyond cosine similarity** — no ANN indexes, no vector DBs
- **NO refactoring of pipeline duplication** (handlers.ts vs offscreen/main.ts) — pre-existing issue, out of scope

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks are verifiable WITHOUT any human action.
> Every criterion uses `bun test` commands or structural grep checks.

### Test Decision
- **Infrastructure exists**: YES (42 test files, Bun test, `bunfig.toml`)
- **Automated tests**: YES (TDD — mandated by AGENTS.md)
- **Framework**: `bun test` (co-located `*.test.ts` files)

### TDD Workflow Per Task
Each TODO follows RED-GREEN-REFACTOR:
1. **RED**: Write failing test first
2. **GREEN**: Implement minimum code to pass
3. **REFACTOR**: Clean up while keeping green

### Agent-Executed QA Scenarios
All verification via `bun test` commands with specific file paths and expected outcomes. No browser testing required for this infrastructure work.

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Foundation — Start Immediately):
├── Task 1: Establish test baseline
├── Task 2: IndexedDB mock infrastructure
└── Task 3: Extract similarity utilities (after Task 1)

Wave 2 (Core Memory — After Wave 1):
├── Task 4: MemoryRecord types + MemoryStore (depends: 2, 3)
├── Task 5: Retain module (depends: 4)
└── Task 6: Recall module (depends: 4)

Wave 3 (Maintenance + Integration — After Wave 2):
├── Task 7: Reflect module (depends: 4)
├── Task 8: Migration (depends: 4)
├── Task 9: Wire Discovery Feed + Content Filter (depends: 5, 6)
├── Task 10: Wire Predictive Preload + Temporal Routines (depends: 5, 6)
└── Task 11: Wire Auto-Interactions + Intent Labeling (depends: 5, 6)

Wave 4 (Validation — After Wave 3):
└── Task 12: Full regression + integration validation (depends: all)

Critical Path: Task 1 → Task 3 → Task 4 → Task 5 → Task 6 → Task 9 → Task 12
Parallel Speedup: ~40% faster than sequential
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 3 | 2 |
| 2 | None | 4 | 1 |
| 3 | 1 | 4 | 2 |
| 4 | 2, 3 | 5, 6, 7, 8 | None |
| 5 | 4 | 9, 10, 11 | 6 |
| 6 | 4 | 9, 10, 11 | 5 |
| 7 | 4 | 12 | 5, 6, 8, 9, 10, 11 |
| 8 | 4 | 12 | 5, 6, 7, 9, 10, 11 |
| 9 | 5, 6 | 12 | 7, 8, 10, 11 |
| 10 | 5, 6 | 12 | 7, 8, 9, 11 |
| 11 | 5, 6 | 12 | 7, 8, 9, 10 |
| 12 | All | None | None (final) |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Dispatch |
|------|-------|---------------------|
| 1 | 1, 2, 3 | task(category="quick") for 1, 2; task(category="unspecified-low") for 3 |
| 2 | 4, 5, 6 | task(category="deep") for 4; task(category="unspecified-high") for 5, 6 in parallel |
| 3 | 7, 8, 9, 10, 11 | task(category="unspecified-high") for 7, 8; task(category="deep") for 9; task(category="unspecified-low") for 10, 11 |
| 4 | 12 | task(category="deep") for final validation |

---

## TODOs

- [ ] 1. Establish test baseline and verify existing suite

  **What to do**:
  - Run `bun test` and capture exact pass/fail counts
  - Record the baseline: total tests, total pass, total fail, total skip
  - Save baseline to `.sisyphus/evidence/baseline-test-count.txt`
  - Verify all existing tests pass — if any fail, document pre-existing failures

  **Must NOT do**:
  - Do not fix pre-existing test failures
  - Do not modify any test files

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single command execution + documentation. Trivial complexity.
  - **Skills**: []
    - No specialized skills needed.

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 2)
  - **Blocks**: Task 3 (need baseline before making changes)
  - **Blocked By**: None

  **References**:
  - `bunfig.toml` — Test configuration and preload settings
  - `src/test-utils/browser-mock.ts` — Existing mock infrastructure
  - `src/infra/recommendation/engine.test.ts` — Primary recommendation tests (23 tests)
  - `src/infra/recommendation/profiling.test.ts` — Profiling tests (22 tests)
  - `src/test-integration/integration.test.ts` — Integration test suite

  **Acceptance Criteria**:
  - [ ] `bun test` completes without hanging
  - [ ] Baseline count recorded in `.sisyphus/evidence/baseline-test-count.txt`
  - [ ] Format: `TOTAL=N PASS=N FAIL=N SKIP=N DATE=YYYY-MM-DD`

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Full test suite runs and baseline is captured
    Tool: Bash (bun test)
    Preconditions: Project dependencies installed (node_modules exists)
    Steps:
      1. Run: bun test 2>&1 | tee /tmp/test-baseline.txt
      2. Assert: Exit code 0 (all tests pass)
      3. Parse output for total/pass/fail/skip counts
      4. Write counts to .sisyphus/evidence/baseline-test-count.txt
    Expected Result: All existing tests pass, baseline recorded
    Evidence: .sisyphus/evidence/baseline-test-count.txt
  ```

  **Commit**: NO (no code changes)

---

- [ ] 2. Create IndexedDB test mock infrastructure

  **What to do**:
  - Install `fake-indexeddb` npm package: `bun add -d fake-indexeddb`
  - Create `src/test-utils/indexeddb-mock.ts` that exposes a setup function
  - Wire IndexedDB mock into test preload (update `bunfig.toml` or test setup)
  - Write a smoke test proving IndexedDB operations work in test environment
  - Test file: `src/test-utils/indexeddb-mock.test.ts`

  **Must NOT do**:
  - Do not modify existing browser-mock.ts
  - Do not change test infrastructure for existing tests

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Package install + small mock file + smoke test. Well-defined scope.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 1)
  - **Blocks**: Task 4 (MemoryStore needs IndexedDB mock for TDD)
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/test-utils/browser-mock.ts` — Existing mock pattern (chrome.storage, chrome.alarms, etc.)
  - `bunfig.toml` — Test preload configuration

  **API/Type References**:
  - `fake-indexeddb` npm package — Provides `indexedDB`, `IDBKeyRange` globals for Node/Bun environments
  - MDN IndexedDB API — `open()`, `createObjectStore()`, `transaction()`, `objectStore()` patterns

  **Test References**:
  - `src/infra/recommendation/engine.test.ts:1-20` — Test file structure pattern (imports, beforeEach, describe blocks)

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file: `src/test-utils/indexeddb-mock.test.ts`
  - [ ] RED: Test that `indexedDB.open()` returns a valid IDBDatabase
  - [ ] GREEN: Mock provides working IndexedDB
  - [ ] `bun test src/test-utils/indexeddb-mock.test.ts` → PASS
  - [ ] `bun test` → ALL tests pass (baseline preserved — no regressions)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: IndexedDB mock provides working database operations
    Tool: Bash (bun test)
    Preconditions: fake-indexeddb installed
    Steps:
      1. Run: bun test src/test-utils/indexeddb-mock.test.ts
      2. Assert: Test creates a database, adds a record, reads it back
      3. Assert: indexedDB global is available without browser environment
    Expected Result: PASS — IndexedDB works in test environment
    Evidence: Terminal output captured

  Scenario: Existing tests unaffected by IndexedDB mock addition
    Tool: Bash (bun test)
    Steps:
      1. Run: bun test
      2. Assert: Total pass count matches baseline from Task 1
    Expected Result: Zero regressions
    Evidence: Compared against .sisyphus/evidence/baseline-test-count.txt
  ```

  **Commit**: YES
  - Message: `feat(memory): add IndexedDB test mock infrastructure`
  - Files: `src/test-utils/indexeddb-mock.ts`, `src/test-utils/indexeddb-mock.test.ts`, `bunfig.toml` (if modified), `package.json`
  - Pre-commit: `bun test`

---

- [ ] 3. Extract similarity utilities to shared module

  **What to do**:
  - Create `src/infra/memory/similarity.ts` with `cosineSimilarity` and `topicsToVector`
  - Copy exact implementations from `scorer.ts:31-45` and `scorer.ts:47-53`
  - Re-export `cosineSimilarity` from `scorer.ts` for backward compatibility: `export { cosineSimilarity } from '../memory/similarity.ts'`
  - Re-export `topicsToVector` where needed (candidate-gen.ts, attention-score.ts already have local copies)
  - Update imports in `candidate-gen.ts` and `attention-score.ts` to use the shared module
  - Remove the duplicated `topicsToVector` definitions from `scorer.ts:47-53`, `candidate-gen.ts:50-56`, `attention-score.ts:22-28`
  - Write tests for the extracted functions
  - Test file: `src/infra/memory/similarity.test.ts`

  **Must NOT do**:
  - Do NOT change the algorithm of `cosineSimilarity` — it's a behavioral contract (tested with exact values like `Math.SQRT1_2`)
  - Do NOT change the algorithm of `topicsToVector`
  - Do NOT modify existing tests — only change import paths in source files

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Mechanical extraction with backward compat. Low risk but needs precision.
  - **Skills**: []
  - **Skills Evaluated but Omitted**:
    - `git-master`: Not needed for this small extraction

  **Parallelization**:
  - **Can Run In Parallel**: NO (depends on Task 1 baseline)
  - **Parallel Group**: Wave 1 (sequential after Task 1)
  - **Blocks**: Task 4 (MemoryStore imports from similarity.ts)
  - **Blocked By**: Task 1 (need baseline before changing any source files)

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/scorer.ts:31-53` — Source of `cosineSimilarity` and `topicsToVector` (canonical implementations)
  - `src/infra/recommendation/candidate-gen.ts:50-56` — Duplicate `topicsToVector`
  - `src/features/content-filter/attention-score.ts:22-28` — Duplicate `topicsToVector`

  **API/Type References**:
  - `src/infra/recommendation/user-embedding.ts:3` — `TopicVector = Record<string, number>` type definition (imported by 7 files)

  **Test References**:
  - `src/infra/recommendation/engine.test.ts:223` — Existing cosine similarity test: `expect(cosineSimilarity({a:1,b:1}, {a:1,b:0})).toBeCloseTo(Math.SQRT1_2)`

  **Why Each Reference Matters**:
  - `scorer.ts:31-53`: The canonical source code to extract — must be byte-for-byte equivalent
  - `engine.test.ts:223`: The regression gate — this test MUST still pass after extraction
  - `candidate-gen.ts:50-56` and `attention-score.ts:22-28`: Import targets that will use the shared module

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file: `src/infra/memory/similarity.test.ts`
  - [ ] Test covers: `cosineSimilarity({a:1,b:1}, {a:1,b:0})` → `Math.SQRT1_2`
  - [ ] Test covers: `cosineSimilarity({}, {a:1})` → `0`
  - [ ] Test covers: `topicsToVector(['a','b','a'])` → `{a:2, b:1}`
  - [ ] `bun test src/infra/memory/similarity.test.ts` → PASS

  **Regression:**
  - [ ] `bun test src/infra/recommendation/engine.test.ts` → ALL existing tests PASS unchanged
  - [ ] `bun test src/features/content-filter/` → PASS
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Extracted similarity functions produce identical results
    Tool: Bash (bun test)
    Steps:
      1. Run: bun test src/infra/memory/similarity.test.ts
      2. Assert: cosineSimilarity({a:1,b:1}, {a:1,b:0}) === Math.SQRT1_2
      3. Assert: cosineSimilarity({}, {}) === 0
      4. Assert: topicsToVector(['x','y','x']) === {x:2, y:1}
    Expected Result: All assertions pass — exact parity with old implementation
    Evidence: Terminal output

  Scenario: Backward-compatible re-exports work
    Tool: Bash (grep + bun test)
    Steps:
      1. Grep: scorer.ts still exports cosineSimilarity (via re-export)
      2. Run: bun test src/infra/recommendation/engine.test.ts
      3. Assert: All 23 tests pass unchanged
    Expected Result: Zero regressions in recommendation engine
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `refactor(memory): extract similarity utilities to shared module`
  - Files: `src/infra/memory/similarity.ts`, `src/infra/memory/similarity.test.ts`, `src/infra/recommendation/scorer.ts`, `src/infra/recommendation/candidate-gen.ts`, `src/features/content-filter/attention-score.ts`
  - Pre-commit: `bun test`

---

- [ ] 4. Implement MemoryRecord types and MemoryStore (IndexedDB CRUD)

  **What to do**:
  - Create `src/infra/memory/types.ts` with:
    ```typescript
    interface MemoryRecord {
      id: string;
      topics: TopicVector;           // Record<string, number>
      confidence: number;            // 0.0–1.0
      scope: FeatureId | 'global';   // which feature created this
      source: string;                // what produced this memory (e.g., 'scoring-batch', 'signal-collection')
      content?: string;              // optional raw text description
      metadata?: Record<string, unknown>;
      createdAt: number;             // timestamp
      updatedAt: number;             // timestamp
    }
    interface MemoryQuery {
      topics?: TopicVector;          // for cosine similarity search
      scope?: FeatureId | 'global';  // filter by scope
      minConfidence?: number;        // minimum confidence threshold
      since?: number;                // timestamp lower bound
      limit?: number;                // max results
    }
    interface MemoryDeps {
      recall: (query: MemoryQuery) => Promise<MemoryRecord[]>;
      retain: (record: Omit<MemoryRecord, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string>;
    }
    ```
  - Create `src/infra/memory/memory-store.ts` with IndexedDB-backed CRUD:
    - `open()` — lazy connection with `onupgradeneeded` schema versioning (DB version 1)
    - `add(record)` — insert new memory record
    - `get(id)` — retrieve by ID
    - `query(query: MemoryQuery)` — search by topic similarity + scope + confidence + time filters
    - `update(id, partial)` — update fields (confidence, topics, metadata)
    - `delete(id)` — remove record
    - `count()` — total record count
    - `estimateSize()` — approximate storage usage in bytes
    - `getConnection()` — lazy IndexedDB connection with auto-reconnect on close
  - Handle `QuotaExceededError` gracefully — trigger emergency compact + retry
  - Handle corrupted data — try-catch on reads, fall back to empty state
  - Object store: `memories` with keyPath `id`, indexes on `scope`, `createdAt`, `confidence`
  - Test file: `src/infra/memory/memory-store.test.ts`

  **Must NOT do**:
  - Do NOT use chrome.storage.local for memory records (IndexedDB only)
  - Do NOT build dense embedding support yet (sparse TopicVector only)
  - Do NOT add LLM calls — this is pure storage

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Core infrastructure module. IndexedDB schema design + TDD requires careful architecture.
  - **Skills**: []
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI involved

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 2 (sequential)
  - **Blocks**: Tasks 5, 6, 7, 8 (all depend on MemoryStore)
  - **Blocked By**: Tasks 2 (IndexedDB mock), 3 (similarity utilities)

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/scorer.ts:12-17` — `ScorerDeps` interface pattern (dependency injection)
  - `src/infra/recommendation/filter.ts:3-6` — `FilterDeps` interface pattern
  - `src/infra/recommendation/user-embedding.ts:5-9` — `EmbeddingDeps` interface pattern
  - `src/infra/storage/state-store.ts:224-231` — Current storage access pattern (async getter/setter)
  - `src/infra/storage/settings.ts:88-116` — `storage.defineItem<T>(key, { fallback })` pattern for chrome.storage

  **API/Type References**:
  - `src/infra/recommendation/user-embedding.ts:3` — `TopicVector = Record<string, number>` type
  - `src/infra/messaging/contracts.ts` — `FeatureId` type for scope
  - `src/infra/memory/similarity.ts` — `cosineSimilarity` function (from Task 3)

  **Test References**:
  - `src/infra/recommendation/engine.test.ts:1-30` — Test structure pattern (describe blocks, beforeEach, mock deps)
  - `src/infra/recommendation/profiling.test.ts` — Pattern for testing data-heavy modules with exact assertions
  - `src/test-utils/indexeddb-mock.ts` — IndexedDB mock (from Task 2)

  **External References**:
  - MDN IndexedDB API: `IDBDatabase.createObjectStore()`, `IDBObjectStore.createIndex()`, `IDBTransaction`
  - `onupgradeneeded` event handler for schema migrations

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file: `src/infra/memory/memory-store.test.ts`
  - [ ] Tests cover: add → get round-trip, query by topic similarity, query by scope, query by confidence, query by time range, update confidence, delete record, count, estimateSize
  - [ ] Tests cover edge cases: empty store query returns [], QuotaExceededError handled, corrupted data returns fallback
  - [ ] `bun test src/infra/memory/memory-store.test.ts` → PASS (≥15 tests)

  **Regression:**
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: MemoryStore CRUD operations
    Tool: Bash (bun test)
    Steps:
      1. Run: bun test src/infra/memory/memory-store.test.ts
      2. Assert: add() stores record with generated id, createdAt, updatedAt
      3. Assert: get(id) retrieves exact record
      4. Assert: query({topics: {react: 1}}) returns records sorted by cosine similarity
      5. Assert: query({scope: 'discovery-feed'}) filters by scope
      6. Assert: query({minConfidence: 0.5}) excludes low-confidence records
      7. Assert: update(id, {confidence: 0.8}) modifies record
      8. Assert: delete(id) removes record, subsequent get returns undefined
      9. Assert: count() returns accurate record count
    Expected Result: All CRUD operations work correctly
    Evidence: Terminal output

  Scenario: Schema versioning works
    Tool: Bash (bun test)
    Steps:
      1. Test opens DB with version 1
      2. Assert: 'memories' object store created with 'id' keyPath
      3. Assert: Indexes exist on 'scope', 'createdAt', 'confidence'
    Expected Result: Schema correctly initialized
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `feat(memory): implement MemoryRecord types and IndexedDB-backed MemoryStore`
  - Files: `src/infra/memory/types.ts`, `src/infra/memory/memory-store.ts`, `src/infra/memory/memory-store.test.ts`
  - Pre-commit: `bun test`

---

- [ ] 5. Implement Retain module (memory extraction from existing LLM responses)

  **What to do**:
  - Create `src/infra/memory/retain.ts` with a `MemoryRetainer` class
  - `RetainerDeps` interface: `{ memoryStore: MemoryStore, getExistingTopics: () => Promise<TopicVector | undefined> }`
  - `retainFromScoringBatch(candidates: ScoredCandidate[], userTopics: TopicVector)`: Parse already-computed LLM scores + topic data from scoring batches → extract topic-weight pairs as memory records
  - `retainFromSignals(signals: UserSignal[])`: Convert raw signals to structured memory (URL → domain → topics, engagement level → confidence)
  - `retainFromTemporalPattern(pattern: TemporalPattern)`: Convert detected pattern to memory (time-slot + day + topics → behavioral memory)
  - `retainFromToneAnalysis(profile: ToneProfile)`: Convert tone profile to memory (formality + verbosity + phrases → interaction memory)
  - EMA merge: when retaining topics that overlap with existing memories, blend using α=0.3 (preserving existing behavior from `UserEmbeddingBuilder`)
  - Deduplication: before storing, query existing memories with similar topics; update if cosine similarity > 0.8 instead of creating new record
  - Fire-and-forget pattern: all retain operations return immediately, memory writes happen async without blocking the caller
  - Test file: `src/infra/memory/retain.test.ts`

  **Must NOT do**:
  - Do NOT make any LLM API calls — extract ONLY from already-computed data
  - Do NOT block the calling function while writing to IndexedDB
  - Do NOT change the ScoredCandidate, UserSignal, TemporalPattern, or ToneProfile types

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Non-trivial extraction logic + EMA merge + dedup. Domain-specific but straightforward.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Task 6)
  - **Parallel Group**: Wave 2 (with Task 6)
  - **Blocks**: Tasks 9, 10, 11 (features need retain before wiring)
  - **Blocked By**: Task 4 (MemoryStore must exist)

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/user-embedding.ts:27-37` — `refresh()` method with EMA merge (the behavior to replicate)
  - `src/infra/recommendation/user-embedding.ts:39-53` — `exponentialMovingAverage()` — exact algorithm to preserve (α=0.3)
  - `src/infra/recommendation/feedback-tracker.ts:12-14` — `record()` method (simple append pattern)
  - `src/infra/recommendation/signal-collector.ts:50-58` — `createSignal()` pattern for UserSignal creation

  **API/Type References**:
  - `src/infra/recommendation/scorer.ts:4-10` — `ScoredCandidate` interface (input to retainFromScoringBatch)
  - `src/infra/messaging/contracts.ts` — `UserSignal` type (input to retainFromSignals)
  - `src/infra/recommendation/temporal-patterns.ts:7-12` — `TemporalPattern` interface (input to retainFromTemporalPattern)
  - `src/features/auto-interactions/tone-profiler.ts:1-6` — `ToneProfile` interface (input to retainFromToneAnalysis)
  - `src/infra/memory/types.ts` — `MemoryRecord` type (from Task 4)

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file: `src/infra/memory/retain.test.ts`
  - [ ] Tests cover: retainFromScoringBatch extracts topics → stores memory with confidence based on LLM score
  - [ ] Tests cover: retainFromSignals converts dwell/scroll/click → memory with engagement-based confidence
  - [ ] Tests cover: retainFromTemporalPattern stores time-slot + topics as behavioral memory
  - [ ] Tests cover: retainFromToneAnalysis stores formality/verbosity as interaction memory
  - [ ] Tests cover: EMA merge when overlapping topics exist (α=0.3 preserved: `old * 0.7 + new * 0.3`)
  - [ ] Tests cover: dedup — similar memory (cosine > 0.8) updates existing rather than creating new
  - [ ] Tests cover: zero LLM calls made (verify no fetch/network calls)
  - [ ] `bun test src/infra/memory/retain.test.ts` → PASS (≥10 tests)

  **Regression:**
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Structural Check:**
  - [ ] `grep -r "requestCompletion\|OpenAiCompatibleClient\|llm" src/infra/memory/retain.ts` → Zero matches (no LLM calls)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Retain extracts memories from scoring batch without LLM calls
    Tool: Bash (bun test)
    Steps:
      1. Run: bun test src/infra/memory/retain.test.ts
      2. Assert: retainFromScoringBatch with 3 scored candidates → 3 memory records stored
      3. Assert: Memory confidence correlates with totalScore (high score → high confidence)
      4. Assert: No network/fetch calls made during entire test suite
    Expected Result: All extraction paths produce correct memories without LLM
    Evidence: Terminal output

  Scenario: EMA merge preserves alpha=0.3
    Tool: Bash (bun test)
    Steps:
      1. Existing memory: topics = {react: 0.8}
      2. Retain new: topics = {react: 0.5}
      3. Assert: merged topics.react = 0.8 * 0.7 + 0.5 * 0.3 = 0.71
    Expected Result: Exact EMA behavior preserved
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `feat(memory): implement Retain module for memory extraction`
  - Files: `src/infra/memory/retain.ts`, `src/infra/memory/retain.test.ts`
  - Pre-commit: `bun test`

---

- [ ] 6. Implement Recall module (memory-enhanced query interface)

  **What to do**:
  - Create `src/infra/memory/recall.ts` with a `MemoryRecaller` class
  - `RecallerDeps` interface: `{ memoryStore: MemoryStore }`
  - `recallForRecommendation(context: { topics: string[], url?: string, domain?: string })`: Returns memories relevant to recommendation context, ranked by cosine similarity with confidence weighting
  - `recallForFeature(featureId: FeatureId, context: { topics?: string[] })`: Returns memories scoped to a specific feature + global memories
  - `recallAsTopicVector()`: Aggregate all high-confidence memories into a single TopicVector (drop-in replacement for `getUserEmbedding()`)
  - `recallAsTemporalPatterns()`: Query behavioral memories, convert back to `TemporalPattern[]` format
  - `recallAsToneProfile()`: Query interaction memories, convert back to `ToneProfile` format
  - `recallAsFeedbackScores()`: Query memories with positive/negative sentiment, return `Record<string, number>` (drop-in replacement for `getFeedbackScores()`)
  - Token budget enforcement: `recallForRecommendation` limits results to fit within 500-token context budget
  - Confidence-weighted ranking: `finalRank = cosineSimilarity * confidence`
  - Test file: `src/infra/memory/recall.test.ts`

  **Must NOT do**:
  - Do NOT make LLM calls during recall
  - Do NOT modify the return types expected by existing features (TopicVector, TemporalPattern[], ToneProfile, Record<string, number>)
  - Do NOT change the MemoryStore query API (use it as-is from Task 4)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Multiple recall adapters mapping memories back to existing type contracts. Requires understanding of each feature's consumption pattern.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Task 5)
  - **Parallel Group**: Wave 2 (with Task 5)
  - **Blocks**: Tasks 9, 10, 11 (features need recall interface)
  - **Blocked By**: Task 4 (MemoryStore must exist)

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/candidate-gen.ts:73-77` — How `getUserEmbedding()` is consumed (cosine similarity against candidates)
  - `src/infra/recommendation/scorer.ts:67` — How `getUserEmbedding()` feeds into scoring
  - `src/infra/recommendation/filter.ts:39-42` — How `getFeedbackScores()` feeds into filtering
  - `src/features/content-filter/attention-score.ts:36` — How user embedding is consumed by content filter
  - `src/features/temporal-routines/workspace-preparer.ts:80` — How temporal patterns feed `getUrlsForTopics()`

  **API/Type References**:
  - `src/infra/recommendation/user-embedding.ts:3` — `TopicVector` return type for `recallAsTopicVector()`
  - `src/infra/recommendation/temporal-patterns.ts:7-12` — `TemporalPattern` return type for `recallAsTemporalPatterns()`
  - `src/features/auto-interactions/tone-profiler.ts:1-6` — `ToneProfile` return type for `recallAsToneProfile()`
  - `src/infra/memory/types.ts` — `MemoryQuery`, `MemoryRecord` types

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file: `src/infra/memory/recall.test.ts`
  - [ ] Tests cover: `recallAsTopicVector()` aggregates memories into valid TopicVector (Record<string, number>)
  - [ ] Tests cover: `recallAsTopicVector()` returns undefined when no memories exist (matching existing getUserEmbedding behavior)
  - [ ] Tests cover: `recallAsFeedbackScores()` returns Record<string, number> with positive/negative scores
  - [ ] Tests cover: `recallAsTemporalPatterns()` returns TemporalPattern[] from behavioral memories
  - [ ] Tests cover: `recallAsToneProfile()` returns ToneProfile from interaction memories
  - [ ] Tests cover: `recallForRecommendation()` ranks by cosine similarity * confidence
  - [ ] Tests cover: Token budget enforcement (results capped at 500-token equivalent)
  - [ ] Tests cover: empty store returns appropriate defaults (undefined, [], {})
  - [ ] `bun test src/infra/memory/recall.test.ts` → PASS (≥12 tests)

  **Regression:**
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: recallAsTopicVector is a valid drop-in for getUserEmbedding
    Tool: Bash (bun test)
    Steps:
      1. Store 3 memories: {topics: {react:0.8, ts:0.6}}, {topics: {react:0.3, node:0.5}}, {topics: {go:0.2}}
      2. Call recallAsTopicVector()
      3. Assert: result is Record<string, number> with merged topic weights
      4. Assert: 'react' weight combines from multiple memories
      5. Assert: All keys are strings, all values are numbers ≥ 0
    Expected Result: TopicVector aggregated correctly from memories
    Evidence: Terminal output

  Scenario: Empty store returns undefined (matching existing behavior)
    Tool: Bash (bun test)
    Steps:
      1. Call recallAsTopicVector() on empty MemoryStore
      2. Assert: result is undefined
    Expected Result: Backward-compatible undefined return
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `feat(memory): implement Recall module with feature-specific adapters`
  - Files: `src/infra/memory/recall.ts`, `src/infra/memory/recall.test.ts`
  - Pre-commit: `bun test`

---

- [ ] 7. Implement Reflect module (periodic maintenance cycle)

  **What to do**:
  - Create `src/infra/memory/reflect.ts` with a `MemoryReflector` class
  - `ReflectorDeps` interface: `{ memoryStore: MemoryStore, checkpoint: (progress) => Promise<void>, getCheckpoint: () => Promise<ReflectCheckpoint | undefined> }`
  - `reflect(now: number)`: Main maintenance cycle that runs three operations:
    1. **Decay**: Reduce confidence by age using 30-day half-life: `newConfidence = confidence * 0.5^(ageMs / HALF_LIFE_MS)`. This preserves the existing `FeedbackTracker` decay behavior.
    2. **Merge**: Find memory pairs with cosine similarity > 0.85 on topics — merge into single record, combine confidence, unify metadata
    3. **Compact**: Delete records where decayed confidence < 0.05, but keep at least top 50 per scope (minimum retention policy)
  - Storage cap enforcement: if `count() > 10000` or `estimateSize() > 50MB`, delete lowest-confidence records until under cap
  - Checkpoint/resume: after processing each batch of 100 records, save progress. If service worker dies, resume from checkpoint.
  - Register as chrome.alarm job: `memory-reflect` alarm every 120 minutes
  - Test file: `src/infra/memory/reflect.test.ts`

  **Must NOT do**:
  - Do NOT make LLM calls in v1 Reflect (no "intelligent summarization")
  - Do NOT change the 30-day half-life constant
  - Do NOT delete ALL records of any scope (minimum retention: 50 per scope)
  - Do NOT block other alarm handlers

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Maintenance logic with decay math, merge algorithm, checkpoint/resume. Non-trivial but well-defined.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 8, 9, 10, 11)
  - **Blocks**: Task 12 (needs reflect tested before final validation)
  - **Blocked By**: Task 4 (MemoryStore)

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/feedback-tracker.ts:7,20-28` — 30-day half-life decay formula: `Math.pow(0.5, ageMs / HALF_LIFE_MS)` — exact algorithm to preserve
  - `src/infra/recommendation/scorer.ts:68-71,104` — Checkpoint/resume pattern with `getCheckpoint()` and `checkpoint(batchIndex, data)`
  - `src/infra/jobs/queue.ts` — Job types and scheduling pattern (`JobType`, `JobScheduler`)
  - `src/entrypoints/background/index.ts:5-10` — Background alarm registration pattern

  **API/Type References**:
  - `src/infra/memory/memory-store.ts` — MemoryStore API (from Task 4)
  - `src/infra/memory/similarity.ts` — cosineSimilarity for merge detection (from Task 3)

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file: `src/infra/memory/reflect.test.ts`
  - [ ] Tests cover: confidence decay with 30-day half-life (record 30 days old → confidence halved)
  - [ ] Tests cover: merge when two memories have cosine similarity > 0.85
  - [ ] Tests cover: compact deletes records below 0.05 confidence
  - [ ] Tests cover: minimum retention (at least 50 records per scope kept regardless)
  - [ ] Tests cover: storage cap enforcement (>10000 records triggers deletion)
  - [ ] Tests cover: checkpoint/resume (interrupt mid-batch → resume from checkpoint)
  - [ ] Tests cover: empty store → reflect completes without error
  - [ ] `bun test src/infra/memory/reflect.test.ts` → PASS (≥10 tests)

  **Regression:**
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: 30-day half-life decay matches FeedbackTracker exactly
    Tool: Bash (bun test)
    Steps:
      1. Create memory with confidence=1.0, createdAt=now-30days
      2. Run reflect(now)
      3. Assert: memory.confidence ≈ 0.5 (toBeCloseTo(0.5, 2))
      4. Create memory with confidence=1.0, createdAt=now-60days
      5. Run reflect(now)
      6. Assert: memory.confidence ≈ 0.25
    Expected Result: Decay matches 30-day half-life
    Evidence: Terminal output

  Scenario: Storage cap prevents unbounded growth
    Tool: Bash (bun test)
    Steps:
      1. Insert 10050 records
      2. Run reflect()
      3. Assert: count() ≤ 10000
      4. Assert: Deleted records are lowest-confidence
    Expected Result: Cap enforced, lowest quality removed
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `feat(memory): implement Reflect module with decay, merge, and compaction`
  - Files: `src/infra/memory/reflect.ts`, `src/infra/memory/reflect.test.ts`
  - Pre-commit: `bun test`

---

- [ ] 8. Implement one-shot migration from chrome.storage.local to IndexedDB

  **What to do**:
  - Create `src/infra/memory/migration.ts` with a `migrateToMemoryStore()` function
  - On first run (check a `local:memoryMigrationComplete` flag):
    1. Read `local:userEmbedding` → convert TopicVector to a global-scope memory record with confidence=0.8
    2. Read `local:feedbackScores` → convert each topic score to a memory record (positive=high confidence, negative=low confidence)
    3. Read `local:recommendationHistory` → convert high-engagement entries to in-network memories
    4. Write all converted records to IndexedDB via MemoryStore
    5. Set `local:memoryMigrationComplete = true`
    6. Clear old keys: `local:userEmbedding`, `local:feedbackScores` (keep `local:recommendationHistory` — still used by CandidateGenerator)
  - Clear `session:recommendationCheckpoint` and `session:scorerCheckpoint` (checkpoint format may be incompatible)
  - If migration fails, log error but don't crash — extension works with empty memory store
  - Test file: `src/infra/memory/migration.test.ts`

  **Must NOT do**:
  - Do NOT delete `local:recommendationHistory` (still used by CandidateGenerator for browsing history)
  - Do NOT delete `local:trendingContent` (still used by CandidateGenerator)
  - Do NOT build rollback — one-shot only
  - Do NOT run migration if `local:memoryMigrationComplete` is already true

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Data migration with multiple sources, type conversions, and idempotency guard.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 7, 9, 10, 11)
  - **Blocks**: Task 12
  - **Blocked By**: Task 4 (MemoryStore)

  **References**:

  **Pattern References**:
  - `src/infra/storage/state-store.ts:241-246` — `getUserEmbedding()` / `setUserEmbedding()` (read path for migration)
  - `src/infra/storage/state-store.ts:257-262` — `getFeedbackScores()` / `setFeedbackScores()` (read path)
  - `src/infra/storage/state-store.ts:233-238` — `getRecentHistory()` (read path)
  - `src/infra/storage/settings.ts:88-116` — Storage item definitions (key names, fallback values)

  **API/Type References**:
  - `src/infra/recommendation/user-embedding.ts:3` — `TopicVector` type (source format)
  - `src/infra/recommendation/candidate-gen.ts:4-13` — `HistoryEntry` interface (source format)
  - `src/infra/memory/types.ts` — `MemoryRecord` (target format)

  **Acceptance Criteria**:

  **TDD:**
  - [ ] Test file: `src/infra/memory/migration.test.ts`
  - [ ] Tests cover: TopicVector with 5 topics → 1 global memory record with merged topics
  - [ ] Tests cover: feedbackScores with positive/negative scores → separate memory records
  - [ ] Tests cover: migration sets `local:memoryMigrationComplete = true`
  - [ ] Tests cover: second call is no-op when flag is already set
  - [ ] Tests cover: migration failure doesn't crash (graceful degradation)
  - [ ] Tests cover: old keys cleared after successful migration
  - [ ] `bun test src/infra/memory/migration.test.ts` → PASS (≥8 tests)

  **Regression:**
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Migration converts existing data correctly
    Tool: Bash (bun test)
    Steps:
      1. Seed mock chrome.storage.local with userEmbedding={react:0.8, ts:0.5} and feedbackScores={react:0.3, crypto:-0.5}
      2. Run migrateToMemoryStore()
      3. Assert: MemoryStore contains record with topics {react:0.8, ts:0.5}, confidence=0.8, scope='global'
      4. Assert: MemoryStore contains record with topics {crypto:1}, confidence reflecting negative feedback
      5. Assert: local:memoryMigrationComplete === true
    Expected Result: All existing data migrated to memory records
    Evidence: Terminal output

  Scenario: Migration is idempotent
    Tool: Bash (bun test)
    Steps:
      1. Run migrateToMemoryStore() twice
      2. Assert: MemoryStore record count is same after second run
    Expected Result: Second run is no-op
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `feat(memory): implement one-shot migration from chrome.storage to IndexedDB`
  - Files: `src/infra/memory/migration.ts`, `src/infra/memory/migration.test.ts`
  - Pre-commit: `bun test`

---

- [ ] 9. Wire Discovery Feed + Content Filter to Memory (highest impact features)

  **What to do**:
  - **Background handlers** (`src/entrypoints/background/handlers.ts`):
    - Replace `getUserEmbedding()` dep in recommendation pipeline construction with `recaller.recallAsTopicVector()`
    - Replace `getFeedbackScores()` dep in filter construction with `recaller.recallAsFeedbackScores()`
    - After pipeline completes, call `retainer.retainFromScoringBatch()` with scored candidates (fire-and-forget)
    - Call `migrateToMemoryStore()` on first handler initialization
  - **Offscreen document** (`src/entrypoints/offscreen/main.ts`):
    - Mirror the same dependency replacements as handlers.ts (pipeline is duplicated)
    - MemoryStore IndexedDB connection created lazily in offscreen document
  - **Content Filter** (`src/features/content-filter/index.ts`):
    - Replace `getUserEmbedding()` in `AttentionScoreTracker` deps with `recaller.recallAsTopicVector()`
  - **Discovery Feed** (`src/features/discovery-feed/feed-signals.ts`):
    - After positive/negative feedback, call `retainer.retainFromSignals()` to capture feedback as memories
  - **Signal reporting** (`src/entrypoints/content/index.tsx`):
    - After signal reporting, call `retainer.retainFromSignals()` with the reported signals (fire-and-forget)
  - Preserve backward compatibility: if MemoryStore is empty (pre-migration), fall back to old `getUserEmbedding()` / `getFeedbackScores()` paths
  - Test file: `src/infra/memory/integration-wiring.test.ts` (or update existing feature tests)

  **Must NOT do**:
  - Do NOT modify existing tests (engine.test.ts, profiling.test.ts, etc.)
  - Do NOT change the recommendation pipeline logic (pipeline.ts, scorer.ts, filter.ts, candidate-gen.ts)
  - Do NOT change ProtocolMap message contracts
  - Do NOT change scoring weights (0.3, 0.2, 0.2, 0.3)

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Wiring across multiple files with backward compatibility. Highest-risk integration task. Pipeline duplication must be handled carefully.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Tasks 7, 8, 10, 11)
  - **Parallel Group**: Wave 3
  - **Blocks**: Task 12
  - **Blocked By**: Tasks 5 (Retain), 6 (Recall)

  **References**:

  **Pattern References**:
  - `src/entrypoints/background/handlers.ts:73-76` — Current recommendation pipeline import/construction
  - `src/entrypoints/background/handlers.ts:250-300` — `runRecommendations()` function with deps wired to state-store
  - `src/entrypoints/offscreen/main.ts:16-19,27-104` — Duplicated pipeline construction (MUST be updated in parallel)
  - `src/features/content-filter/index.ts:120-143` — `getUserEmbedding()` call in content filter
  - `src/features/content-filter/attention-score.ts:36` — AttentionScoreTracker consuming user embedding
  - `src/features/discovery-feed/feed-signals.ts` — Feedback signal reporting

  **API/Type References**:
  - `src/infra/memory/recall.ts` — `recallAsTopicVector()`, `recallAsFeedbackScores()` (from Task 6)
  - `src/infra/memory/retain.ts` — `retainFromScoringBatch()`, `retainFromSignals()` (from Task 5)
  - `src/infra/memory/migration.ts` — `migrateToMemoryStore()` (from Task 8)
  - `src/infra/storage/state-store.ts:241,257` — `getUserEmbedding()`, `getFeedbackScores()` (being replaced)

  **Acceptance Criteria**:

  **TDD:**
  - [ ] New test file or tests added: verify wiring injects memory deps correctly
  - [ ] Tests verify fallback to old paths when MemoryStore is empty

  **Regression:**
  - [ ] `bun test src/infra/recommendation/engine.test.ts` → ALL 23 tests PASS unchanged
  - [ ] `bun test src/features/content-filter/` → ALL tests PASS
  - [ ] `bun test src/features/discovery-feed/` → ALL tests PASS
  - [ ] `bun test src/entrypoints/background/handlers.test.ts` → ALL tests PASS
  - [ ] `bun test src/infra/offscreen/` → ALL tests PASS
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Recommendation pipeline uses memory instead of raw TopicVector
    Tool: Bash (bun test)
    Steps:
      1. Run: bun test src/entrypoints/background/handlers.test.ts
      2. Assert: getRecommendations handler calls recallAsTopicVector
      3. Assert: Pipeline produces valid scored candidates
      4. Assert: After pipeline, retainFromScoringBatch is called
    Expected Result: Memory integrated into recommendation flow
    Evidence: Terminal output

  Scenario: Content filter uses memory-backed user embedding
    Tool: Bash (bun test)
    Steps:
      1. Run: bun test src/features/content-filter/
      2. Assert: AttentionScoreTracker deps resolved via recaller
    Expected Result: All existing content filter tests pass
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `feat(memory): wire Discovery Feed and Content Filter to memory infrastructure`
  - Files: `src/entrypoints/background/handlers.ts`, `src/entrypoints/offscreen/main.ts`, `src/features/content-filter/index.ts`, `src/features/discovery-feed/feed-signals.ts`, `src/entrypoints/content/index.tsx`
  - Pre-commit: `bun test`

---

- [ ] 10. Wire Predictive Preload + Temporal Routines to Memory

  **What to do**:
  - **Predictive Preload** (`src/features/predictive-preload/`):
    - Wire `retainFromSignals()` into the preload signal reporting path
    - Predictor can optionally receive memory context for better predictions (inject via `recallForFeature('predictive-preload')`)
  - **Temporal Routines** (`src/features/temporal-routines/`):
    - Replace `TemporalPatternDetector.detect()` result consumption with `recaller.recallAsTemporalPatterns()`
    - Wire `retainFromTemporalPattern()` after pattern detection to store as memory
    - `WorkspacePreparer` continues to consume `TemporalPattern[]` — no API change needed
    - Background wiring in `src/entrypoints/background/index.ts` updated to use recaller
  - Keep `TemporalPatternDetector` alive as the detection algorithm — it produces patterns, Retain stores them as memories, Recall retrieves them

  **Must NOT do**:
  - Do NOT change TemporalPatternDetector algorithm or thresholds
  - Do NOT modify the WorkspacePreparer interface
  - Do NOT modify existing feature test files

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Straightforward wiring following the pattern established in Task 9. Lower risk.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Tasks 7, 8, 9, 11)
  - **Parallel Group**: Wave 3
  - **Blocks**: Task 12
  - **Blocked By**: Tasks 5 (Retain), 6 (Recall)

  **References**:

  **Pattern References**:
  - Task 9 wiring pattern — follow the same dependency injection approach
  - `src/entrypoints/background/index.ts:5-10` — Background init with TemporalPatternDetector
  - `src/features/temporal-routines/workspace-preparer.ts:48-86` — WorkspacePreparer consuming TemporalPattern[]
  - `src/features/predictive-preload/predictor.ts:14-17` — PredictorDeps interface

  **Acceptance Criteria**:

  **Regression:**
  - [ ] `bun test src/features/temporal-routines/` → ALL tests PASS
  - [ ] `bun test src/features/predictive-preload/` → ALL tests PASS
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Commit**: YES
  - Message: `feat(memory): wire Predictive Preload and Temporal Routines to memory`
  - Files: `src/features/predictive-preload/index.ts`, `src/features/temporal-routines/`, `src/entrypoints/background/index.ts`
  - Pre-commit: `bun test`

---

- [ ] 11. Wire Auto-Interactions + Intent Labeling to Memory

  **What to do**:
  - **Auto-Interactions** (`src/features/auto-interactions/`):
    - Replace stubbed `ToneProfiler` storage with memory-backed storage:
      - `loadProfile` → `recaller.recallAsToneProfile()`
      - `saveProfile` → `retainer.retainFromToneAnalysis()`
    - This is the FIRST time ToneProfiler actually persists — currently `loadProfile` returns undefined and `saveProfile` is no-op
  - **Intent Labeling** (`src/features/intent-labeling/`):
    - Inject memory context into LLM scoring prompts: when calling `batchScore()`, prepend user interest context from `recaller.recallForFeature('intent-labeling')`
    - Token budget: max 500 tokens of memory context prepended
    - This should improve scoring accuracy since the LLM knows what the user cares about

  **Must NOT do**:
  - Do NOT modify the ToneProfiler class itself — only change the deps injected
  - Do NOT exceed 500-token budget for memory context injection
  - Do NOT modify existing test files

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Straightforward wiring. ToneProfiler is currently stubbed so this is essentially "first implementation" for persistence.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Tasks 7, 8, 9, 10)
  - **Parallel Group**: Wave 3
  - **Blocks**: Task 12
  - **Blocked By**: Tasks 5 (Retain), 6 (Recall)

  **References**:

  **Pattern References**:
  - `src/features/auto-interactions/index.ts:71-72` — Current stubbed deps: `loadProfile: async () => undefined, saveProfile: async () => {}`
  - `src/features/auto-interactions/tone-profiler.ts:8-12` — ToneProfilerDeps interface
  - `src/features/intent-labeling/scoring.ts:1-5` — ScoringDeps.batchScore interface

  **Acceptance Criteria**:

  **Regression:**
  - [ ] `bun test src/features/auto-interactions/` → ALL tests PASS
  - [ ] `bun test src/features/intent-labeling/` → ALL tests PASS
  - [ ] `bun test` → ALL tests pass (baseline preserved)

  **Commit**: YES
  - Message: `feat(memory): wire Auto-Interactions and Intent Labeling to memory`
  - Files: `src/features/auto-interactions/index.ts`, `src/features/intent-labeling/index.ts`
  - Pre-commit: `bun test`

---

- [ ] 12. Full regression validation and integration smoke test

  **What to do**:
  - Run complete test suite: `bun test`
  - Compare pass count against baseline from Task 1 — must be ≥ baseline (new tests added, zero old tests broken)
  - Run recommendation-specific tests: `bun test src/infra/recommendation/`
  - Run all feature tests: `bun test src/features/`
  - Run integration tests: `bun test src/test-integration/`
  - Run all memory module tests: `bun test src/infra/memory/`
  - Verify structural constraints:
    - `grep -r "requestCompletion\|OpenAiCompatibleClient" src/infra/memory/retain.ts src/infra/memory/recall.ts` → Zero matches (no LLM calls in retain/recall)
    - `grep -r "local:userEmbedding" src/` → Only appears in migration.ts and settings.ts (not in feature code)
  - Record final test counts in `.sisyphus/evidence/final-test-count.txt`

  **Must NOT do**:
  - Do not skip any test file
  - Do not ignore pre-existing failures (document them)

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Final validation requires thorough analysis of all test results and structural verification.
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO (final gate)
  - **Parallel Group**: Wave 4 (final)
  - **Blocks**: None (completion)
  - **Blocked By**: ALL previous tasks

  **References**:
  - `.sisyphus/evidence/baseline-test-count.txt` — Baseline from Task 1
  - All `src/infra/memory/*.test.ts` files — New memory tests
  - All `src/infra/recommendation/*.test.ts` files — Regression gate
  - All `src/features/**/*.test.ts` files — Feature regression gate

  **Acceptance Criteria**:
  - [ ] `bun test` → ALL tests pass
  - [ ] Final pass count ≥ baseline pass count (new tests added)
  - [ ] Zero existing test modifications
  - [ ] No LLM calls in retain.ts or recall.ts (structural check)
  - [ ] `local:userEmbedding` only referenced in migration.ts and settings.ts
  - [ ] `.sisyphus/evidence/final-test-count.txt` recorded

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Complete regression suite passes
    Tool: Bash (bun test)
    Steps:
      1. Run: bun test 2>&1 | tee /tmp/test-final.txt
      2. Parse output for total/pass/fail counts
      3. Compare against .sisyphus/evidence/baseline-test-count.txt
      4. Assert: PASS_FINAL >= PASS_BASELINE
      5. Assert: FAIL_FINAL == 0
    Expected Result: Zero regressions, new tests added
    Evidence: .sisyphus/evidence/final-test-count.txt

  Scenario: No LLM calls in retain/recall (structural verification)
    Tool: Bash (grep)
    Steps:
      1. grep -r "requestCompletion\|OpenAiCompatibleClient\|fetch(" src/infra/memory/retain.ts src/infra/memory/recall.ts
      2. Assert: Zero matches
    Expected Result: Memory extraction is parsing-only, no API calls
    Evidence: Terminal output
  ```

  **Commit**: YES
  - Message: `chore(memory): final regression validation — all tests pass`
  - Files: `.sisyphus/evidence/final-test-count.txt`
  - Pre-commit: `bun test`

---

## Commit Strategy

| After Task | Message | Key Files | Verification |
|------------|---------|-----------|--------------|
| 2 | `feat(memory): add IndexedDB test mock infrastructure` | indexeddb-mock.ts | bun test |
| 3 | `refactor(memory): extract similarity utilities to shared module` | similarity.ts, scorer.ts | bun test |
| 4 | `feat(memory): implement MemoryRecord types and IndexedDB-backed MemoryStore` | types.ts, memory-store.ts | bun test |
| 5 | `feat(memory): implement Retain module for memory extraction` | retain.ts | bun test |
| 6 | `feat(memory): implement Recall module with feature-specific adapters` | recall.ts | bun test |
| 7 | `feat(memory): implement Reflect module with decay, merge, and compaction` | reflect.ts | bun test |
| 8 | `feat(memory): implement one-shot migration from chrome.storage to IndexedDB` | migration.ts | bun test |
| 9 | `feat(memory): wire Discovery Feed and Content Filter to memory infrastructure` | handlers.ts, offscreen/main.ts | bun test |
| 10 | `feat(memory): wire Predictive Preload and Temporal Routines to memory` | background/index.ts | bun test |
| 11 | `feat(memory): wire Auto-Interactions and Intent Labeling to memory` | auto-interactions, intent-labeling | bun test |
| 12 | `chore(memory): final regression validation — all tests pass` | evidence files | bun test |

---

## Success Criteria

### Verification Commands
```bash
# All tests pass with zero regressions
bun test

# Memory module has comprehensive coverage
bun test src/infra/memory/

# Recommendation pipeline still works correctly
bun test src/infra/recommendation/

# All features still work
bun test src/features/

# Integration tests pass
bun test src/test-integration/

# No LLM calls in retain/recall
grep -r "requestCompletion\|OpenAiCompatibleClient" src/infra/memory/retain.ts src/infra/memory/recall.ts
# Expected: no matches
```

### Final Checklist
- [ ] All "Must Have" present (behavioral contracts preserved, schema versioning, storage cap, token budget)
- [ ] All "Must NOT Have" absent (no external services, no extra LLM calls, no UI, no test modifications)
- [ ] All tests pass — `bun test` exit code 0
- [ ] New module at `src/infra/memory/` with types, store, retain, recall, reflect, migration, similarity
- [ ] All 6 features consuming memories via recall interface
- [ ] Migration successfully converts old TopicVector + feedback data
- [ ] Reflect cycle registered as chrome.alarm (120-minute interval)
