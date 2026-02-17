# Local Tone Analysis with Learnable Scoring Integration

## TL;DR

> **Quick Summary**: Replace the LLM-based tone analysis in auto-interactions with a local go_emotions model (28 emotion labels) running via `@xenova/transformers` in the offscreen document. Add a tone preference learning system that tracks what emotional tone the user gravitates toward, and integrate tone as a 4th scoring signal in the recommendation engine.
> 
> **Deliverables**:
> - Local tone classifier running go_emotions model (quantized INT8, ~125MB) in a dedicated web worker
> - Tone preference tracker with IndexedDB persistence and 90-day half-life exponential decay
> - Updated `ToneProfile` interface (drops `commonPhrases`, adds `emotions` and `dominantEmotions`)
> - Recommendation scorer updated: `0.40 × relevance + 0.20 × recency + 0.20 × engagement + 0.20 × tone`
> - ContentItemTracker triggers tone analysis on engaged content for preference learning
> - Auto-interactions fully local for tone detection; LLM still used only for reply text generation
> 
> **Estimated Effort**: Large
> **Parallel Execution**: YES — 6 waves, up to 7 concurrent tasks
> **Critical Path**: T1 → T3 → T5 → T11 → T14 → F1-F4

---

## Context

### Original Request
Add tone analysis using a local ML model to replace the current LLM-based approach in auto-interactions. Integrate tone into the scoring system where it can affect reactions. The tone signal should be learned from user engagement (not hardcoded positive=good), evolving slower than topic preferences.

### Interview Summary
**Key Discussions**:
- **Scope**: Tone affects ALL systems — auto-reply matching, content scoring (learned), engagement prediction
- **Model**: go_emotions 28-label multi-emotion model via `@xenova/transformers` (quantized INT8)
- **LLM replacement**: Fully replace LLM for tone analysis. Reply generation still uses LLM with enriched ToneProfile.
- **Scoring weight**: Tone as 4th signal at 0.20 weight, rebalancing others to 0.40/0.20/0.20
- **Learning**: Tone preferences evolve like topic preferences but with longer half-life (~90 days)
- **commonPhrases**: Drop from ToneProfile (local model cannot extract phrases)
- **Trigger**: ContentItemTracker triggers tone analysis on observed content items

**Research Findings**:
- `@xenova/transformers` is already a dependency — used for embeddings (`all-MiniLM-L6-v2`)
- `SamLowe/roberta-base-go_emotions` quantized INT8 ≈ 125MB, inference ~80-150ms/paragraph
- Offscreen document pattern already established for heavy computation
- `local-embedder.ts` provides the exact factory pattern to follow (NOT `embedding-worker.ts` which is unused)
- `loadProfile`/`saveProfile` in ToneProfiler are **stubbed** (return undefined/noop) — storage must be built
- `FeedbackTracker` is in-memory only — TonePreferenceTracker needs IndexedDB for 90-day half-life
- `llmScore` field on `ScoredCandidate` is dead code but has wide blast radius (used in filter, pipeline, engine test, offscreen main) — add new `toneScore` field instead of repurposing

### Metis Review
**Identified Gaps** (addressed):
- **Memory strategy**: Two models loaded simultaneously risks OOM. Resolved: dedicated web worker for tone classifier isolates memory from embedding model.
- **Candidate tone data**: `Candidate` interface lacks emotion fields. Resolved: enrich `HistoryEntry` and `Candidate` with optional `emotions` field; pre-compute on engagement.
- **Persistence**: FeedbackTracker is in-memory; 90-day half-life requires IndexedDB. Resolved: new `emotionPreferences` store with DB_VERSION bump 4→5.
- **Stubbed storage**: `loadProfile`/`saveProfile` are noop stubs. Resolved: implement real persistence as part of this change.
- **Cold start**: Model takes 20-40s to download+init first time. Resolved: graceful degradation — toneScore defaults to 0, tone extraction skipped when model not ready.
- **Breaking ToneProfile change**: `commonPhrases` removal breaks existing tests. Resolved: update all tests in auto-interactions.test.ts.
- **ContentItemTracker text truncation**: Already truncates to 500 chars — within go_emotions 512-token limit. No chunking needed.
- **Repurpose vs new field**: `llmScore` has wider blast radius than expected. Resolved: add new `toneScore` field, leave `llmScore` untouched.

---

## Work Objectives

### Core Objective
Replace LLM-based tone analysis with a local go_emotions model, creating a learnable tone preference system that feeds into the recommendation scoring pipeline.

### Concrete Deliverables
- `src/infra/tone/types.ts` — emotion types, ToneProfile v2, constants
- `src/infra/tone/tone-classifier.ts` — local go_emotions classifier factory
- `src/infra/tone/tone-classifier.test.ts` — classifier tests
- `src/infra/tone/emotion-mapper.ts` — 28 emotions → formality/verbosity/sentiment derivation
- `src/infra/tone/emotion-mapper.test.ts` — mapper tests
- `src/infra/tone/tone-worker.ts` — web worker for offscreen document
- `src/infra/tone/tone-preference-tracker.ts` — preference learning with persistence
- `src/infra/tone/tone-preference-tracker.test.ts` — tracker tests
- Updated: `src/features/auto-interactions/tone-profiler.ts` — uses local classifier
- Updated: `src/features/auto-interactions/index.ts` — no LLM call for tone
- Updated: `src/features/auto-interactions/reply-generator.ts` — emotion-enriched prompt
- Updated: `src/features/auto-interactions/auto-interactions.test.ts` — all tests updated
- Updated: `src/infra/recommendation/scorer.ts` — toneScore + new formula
- Updated: `src/infra/recommendation/candidate-gen.ts` — carries emotion data
- Updated: `src/infra/engagement/content-item-tracker.ts` — extractEmotions dep
- Updated: `src/infra/messaging/contracts.ts` — extended UserSignal, engagement events
- Updated: `src/infra/memory/stores.ts` — DB_VERSION 5, emotionPreferences store
- Updated: `src/entrypoints/background/handlers.ts` — wiring
- Updated: `src/entrypoints/offscreen/main.ts` — tone worker initialization

### Definition of Done
- [ ] `bun test src/infra/tone/` → all PASS
- [ ] `bun test src/features/auto-interactions/` → all PASS (updated tests)
- [ ] `bun test src/infra/recommendation/` → all PASS (updated scorer)
- [ ] `bun test src/infra/engagement/` → all PASS (updated tracker)
- [ ] `bun test` → full suite PASS (no regressions)
- [ ] Tone analysis runs without any LLM call
- [ ] Recommendation scoring includes toneScore in totalScore formula

### Must Have
- Local go_emotions model loaded in offscreen document web worker (NOT service worker)
- ToneProfile drops `commonPhrases`, adds `emotions: Record<string, number>` and `dominantEmotions`
- Tone preference tracker with IndexedDB persistence and configurable half-life (default 90 days)
- Scoring formula: `0.40 × relevanceScore + 0.20 × recencyScore + 0.20 × engagementPrediction + 0.20 × toneScore`
- SCORER_VERSION bumped from 2 to 3
- ContentItemTracker triggers tone analysis on observed content
- Graceful degradation: toneScore = 0 when model not loaded or preferences empty
- All engagement-driven (no hardcoded emotion→quality mapping)
- TDD for all new code

### Must NOT Have (Guardrails)
- **No model loading in service worker** — only offscreen document
- **No hardcoded emotion→quality mapping** (e.g., "joy=good, anger=bad") — system LEARNS preferences from engagement
- **No touching embedding model or vector store** — tone classifier is classification-only, separate pipeline
- **No merging extractEmotions into extractTopics** — separate dependency on ContentItemTracker
- **No new UI** — no model download progress bar, no emotion visualization, no emotion-based filter controls
- **No re-tuning existing scoring weights** for relevance/recency/engagement — only add the toneScore term
- **No removing or repurposing llmScore** — add new toneScore field alongside it
- **No WebGPU optimization** — WASM CPU only for v1
- **No new platform support** in auto-interactions — existing GitHub/LinkedIn only
- **No changes to ReplyGenerator logic** — only change what ToneProfile contains and the prompt template

---

## Verification Strategy (MANDATORY)

> **ZERO HUMAN INTERVENTION** — ALL verification is agent-executed. No exceptions.

### Test Decision
- **Infrastructure exists**: YES (`bun test`)
- **Automated tests**: TDD (mandated by AGENTS.md)
- **Framework**: Bun test
- **Approach**: Each task follows RED (failing test) → GREEN (minimal impl) → REFACTOR

### QA Policy
Every task MUST include agent-executed QA scenarios.
Evidence saved to `.sisyphus/evidence/task-{N}-{scenario-slug}.{ext}`.

| Deliverable Type | Verification Tool | Method |
|------------------|-------------------|--------|
| Type definitions | Bash (bun test) | Import types, assert shape |
| Classifier | Bash (bun test) | Mock pipeline, verify output shape + degradation |
| Scorer | Bash (bun test) | Assert formula, checkpoint invalidation, edge cases |
| Integration | Bash (bun test) | Full pipeline end-to-end with mocked model |

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Foundation — types + schema, no dependencies):
├── Task 1: Core type definitions and emotion constants [quick]
└── Task 2: DB schema migration v4→v5 [quick]

Wave 2 (Core modules — all depend on T1/T2, MAX PARALLEL):
├── Task 3: createLocalToneClassifier factory (depends: 1) [deep]
├── Task 4: TonePreferenceTracker with persistence (depends: 1, 2) [unspecified-high]
├── Task 5: ToneProfile persistence (wire loadProfile/saveProfile) (depends: 1, 2) [quick]
├── Task 6: Emotion mapping utilities (depends: 1) [quick]
├── Task 7: ContentItemTracker add extractEmotions dep (depends: 1) [unspecified-high]
├── Task 8: HistoryEntry + Candidate type enrichment (depends: 1) [quick]
└── Task 9: ReplyGenerator prompt template update (depends: 1) [quick]

Wave 3 (Integration — depend on Wave 2 modules):
├── Task 10: ToneProfiler rewrite to use local classifier (depends: 3, 6) [unspecified-high]
├── Task 11: RecommendationScorer toneScore + formula (depends: 4, 8) [deep]
├── Task 12: CandidateGenerator carries emotion data (depends: 8) [quick]
└── Task 13: Tone worker in offscreen document (depends: 3) [unspecified-high]

Wave 4 (Feature wiring — depend on Wave 3):
├── Task 14: Auto-interactions module rewrite (depends: 5, 9, 10) [unspecified-high]
└── Task 15: Offscreen document wiring (depends: 13) [quick]

Wave 5 (Final wiring — depends on most tasks):
└── Task 16: Background handlers wiring (depends: 4, 7, 11, 14, 15) [deep]

Wave FINAL (Verification — after ALL tasks, 4 parallel):
├── Task F1: Plan compliance audit (oracle)
├── Task F2: Code quality review (unspecified-high)
├── Task F3: Real manual QA (unspecified-high)
└── Task F4: Scope fidelity check (deep)

Critical Path: T1 → T3 → T10 → T14 → T16 → F1-F4
Parallel Speedup: ~65% faster than sequential
Max Concurrent: 7 (Wave 2)
```

### Dependency Matrix

| Task | Depends On | Blocks | Wave |
|------|------------|--------|------|
| 1 | — | 3,4,5,6,7,8,9 | 1 |
| 2 | — | 4,5 | 1 |
| 3 | 1 | 10,13 | 2 |
| 4 | 1,2 | 11,16 | 2 |
| 5 | 1,2 | 14 | 2 |
| 6 | 1 | 10 | 2 |
| 7 | 1 | 16 | 2 |
| 8 | 1 | 11,12 | 2 |
| 9 | 1 | 14 | 2 |
| 10 | 3,6 | 14 | 3 |
| 11 | 4,8 | 16 | 3 |
| 12 | 8 | 16 | 3 |
| 13 | 3 | 15 | 3 |
| 14 | 5,9,10 | 16 | 4 |
| 15 | 13 | 16 | 4 |
| 16 | 4,7,11,14,15 | F1-F4 | 5 |
| F1-F4 | 16 | — | FINAL |

### Agent Dispatch Summary

| Wave | # Parallel | Tasks → Agent Category |
|------|------------|----------------------|
| 1 | **2** | T1 → `quick`, T2 → `quick` |
| 2 | **7** | T3 → `deep`, T4 → `unspecified-high`, T5 → `quick`, T6 → `quick`, T7 → `unspecified-high`, T8 → `quick`, T9 → `quick` |
| 3 | **4** | T10 → `unspecified-high`, T11 → `deep`, T12 → `quick`, T13 → `unspecified-high` |
| 4 | **2** | T14 → `unspecified-high`, T15 → `quick` |
| 5 | **1** | T16 → `deep` |
| FINAL | **4** | F1 → `oracle`, F2 → `unspecified-high`, F3 → `unspecified-high`, F4 → `deep` |

---

## TODOs

- [ ] 1. Core type definitions and emotion constants

  **What to do**:
  - RED: Write tests in `src/infra/tone/types.test.ts` asserting:
    - `EMOTION_LABELS` is an array of 28 strings matching go_emotions labels
    - `EmotionScores` type has all 28 labels as keys with number values
    - `ToneProfile` has `formality`, `verbosity`, `sentiment`, `emotions`, `dominantEmotions` (NO `commonPhrases`)
    - `DEFAULT_TONE_PROFILE` has correct shape with all emotions at 0 and `neutral: 1`
    - `ToneClassifierDeps` interface has `loadModel` returning a classification pipeline
    - `TonePreferenceEntry` has `type`, `emotions`, `timestamp`
  - GREEN: Create `src/infra/tone/types.ts` with:
    - `EMOTION_LABELS` constant: all 28 go_emotions labels
    - `EmotionScores` type: `Record<string, number>` (28 emotion keys → score 0-1)
    - `ToneProfile` interface: `{ formality, verbosity, sentiment, emotions: EmotionScores, dominantEmotions: Array<{label: string, score: number}> }`
    - `DEFAULT_TONE_PROFILE` constant
    - `ToneClassifierDeps` interface
    - `TonePreferenceEntry` interface for preference tracker
  - REFACTOR: Ensure all types are well-documented with JSDoc

  **Must NOT do**:
  - Do NOT define any runtime logic — types and constants only
  - Do NOT import from other modules (this is the foundation layer)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Pure type definitions, single file, straightforward
  - **Skills**: []
    - No special skills needed for type definitions

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 2)
  - **Blocks**: Tasks 3, 4, 5, 6, 7, 8, 9
  - **Blocked By**: None (can start immediately)

  **References**:

  **Pattern References**:
  - `src/features/auto-interactions/tone-profiler.ts:1-6` — Current ToneProfile shape to evolve (drop commonPhrases, add emotions)
  - `src/infra/recommendation/feedback-tracker.ts:1-5` — FeedbackEntry pattern to follow for TonePreferenceEntry

  **API/Type References**:
  - `src/infra/embedding/local-embedder.ts:1-13` — EmbedderDeps pattern to follow for ToneClassifierDeps
  - `src/infra/recommendation/candidate-gen.ts:2-11` — HistoryEntry interface that will be extended in Task 8

  **External References**:
  - go_emotions labels: admiration, amusement, anger, annoyance, approval, caring, confusion, curiosity, desire, disappointment, disapproval, disgust, embarrassment, excitement, fear, gratitude, grief, joy, love, nervousness, optimism, pride, realization, relief, remorse, sadness, surprise, neutral

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/types.test.ts` → PASS
  - [ ] `EMOTION_LABELS.length === 28`
  - [ ] `ToneProfile` has NO `commonPhrases` field
  - [ ] All types exported and importable

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Types export correctly and have expected shape
    Tool: Bash (bun test)
    Preconditions: src/infra/tone/types.ts and types.test.ts exist
    Steps:
      1. Run: bun test src/infra/tone/types.test.ts
      2. Assert: all tests pass (0 failures)
      3. Assert: EMOTION_LABELS has exactly 28 entries
      4. Assert: DEFAULT_TONE_PROFILE.emotions has all 28 keys with value 0
      5. Assert: DEFAULT_TONE_PROFILE has no commonPhrases property
    Expected Result: All assertions pass, 0 test failures
    Failure Indicators: Any test failure or import error
    Evidence: .sisyphus/evidence/task-1-types-export.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add core type definitions and emotion constants`
  - Files: `src/infra/tone/types.ts`, `src/infra/tone/types.test.ts`
  - Pre-commit: `bun test src/infra/tone/types.test.ts`

---

- [ ] 2. DB schema migration v4→v5

  **What to do**:
  - RED: Write tests in `src/infra/memory/stores.test.ts` (extend existing) asserting:
    - `DB_VERSION === 5`
    - Upgrade handler from v4→v5 creates `emotionPreferences` object store
    - `emotionPreferences` store has `timestamp` index
  - GREEN: Update `src/infra/memory/stores.ts`:
    - Bump `DB_VERSION` from 4 to 5
    - Add upgrade handler for v4→v5 that creates `emotionPreferences` store with keyPath `id` and index on `timestamp`
  - REFACTOR: Ensure upgrade handler is idempotent

  **Must NOT do**:
  - Do NOT modify existing stores or their schemas
  - Do NOT add migration logic — AGENTS.md says "Ignore migration. There is no user yet."

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Small schema change, existing pattern to follow
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 1)
  - **Blocks**: Tasks 4, 5
  - **Blocked By**: None (can start immediately)

  **References**:

  **Pattern References**:
  - `src/infra/memory/stores.ts` — Current DB_VERSION=4 and existing upgrade handlers (follow same pattern)

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/memory/stores.test.ts` → PASS
  - [ ] `DB_VERSION === 5`
  - [ ] Upgrade creates `emotionPreferences` store

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: DB upgrade creates emotionPreferences store
    Tool: Bash (bun test)
    Preconditions: fake-indexeddb available (already in devDependencies)
    Steps:
      1. Run: bun test src/infra/memory/stores.test.ts
      2. Assert: DB_VERSION constant equals 5
      3. Assert: v4→v5 upgrade handler test passes
    Expected Result: emotionPreferences store created with timestamp index
    Failure Indicators: IndexedDB upgrade error, missing store
    Evidence: .sisyphus/evidence/task-2-db-migration.txt
  ```

  **Commit**: YES
  - Message: `feat(memory): add emotionPreferences store (DB v5)`
  - Files: `src/infra/memory/stores.ts`, `src/infra/memory/stores.test.ts`
  - Pre-commit: `bun test src/infra/memory/stores.test.ts`

---

- [ ] 3. createLocalToneClassifier factory

  **What to do**:
  - RED: Write tests in `src/infra/tone/tone-classifier.test.ts` asserting:
    - `createLocalToneClassifier(deps)` returns object with `classify`, `isReady`, `initialize` methods
    - `classify(text)` returns `EmotionScores` (Record<string, number>) with all 28 labels
    - `classify` calls `deps.loadModel` on first use (lazy init)
    - Subsequent `classify` calls reuse the pipeline (no reload)
    - `isReady()` returns false before init, true after
    - When model not loaded and `classify` is called, it initializes first
    - Per-emotion scores are raw model probabilities (values between 0 and 1)
    - `classify("")` returns default scores (all near 0, neutral near 1)
    - When `deps.loadModel()` throws, `classify` returns DEFAULT_EMOTION_SCORES gracefully
  - GREEN: Create `src/infra/tone/tone-classifier.ts`:
    - Follow `createLocalEmbedder` pattern from `src/infra/embedding/local-embedder.ts:22-49`
    - Lazy-loading singleton with `initPromise` guard
    - `deps.loadModel()` returns a classification pipeline
    - `classify(text: string)` → runs pipeline with `top_k: null` → maps results to `EmotionScores`
    - Graceful error handling: return `DEFAULT_EMOTION_SCORES` on failure
  - REFACTOR: Add type narrowing for pipeline output

  **Must NOT do**:
  - Do NOT load the actual go_emotions model in tests — mock `deps.loadModel`
  - Do NOT import `@xenova/transformers` directly — receive pipeline via deps
  - Do NOT run in service worker context

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Core ML model integration, needs careful error handling and lazy-init pattern
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 4, 5, 6, 7, 8, 9)
  - **Blocks**: Tasks 10, 13
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/infra/embedding/local-embedder.ts:22-49` — EXACT pattern to follow: lazy-load factory with initPromise guard, `isReady()`, graceful degradation
  - `src/infra/embedding/local-embedder.test.ts` — Test structure to mirror

  **API/Type References**:
  - `src/infra/tone/types.ts` (from Task 1) — `ToneClassifierDeps`, `EmotionScores`, `EMOTION_LABELS`, `DEFAULT_EMOTION_SCORES`

  **External References**:
  - Transformers.js text-classification pipeline: `pipeline('text-classification', model, { quantized: true })` returns `(text, {top_k: null}) => [{label, score}]`
  - Model: `SamLowe/roberta-base-go_emotions` — outputs array of `{label: string, score: number}` for all 28 labels when `top_k: null`

  **WHY Each Reference Matters**:
  - `local-embedder.ts` is the canonical pattern for lazy-loading ML models in this codebase — replicate the exact init/guard/fallback logic
  - Types from Task 1 define the contract this classifier must fulfill

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/tone-classifier.test.ts` → PASS (8+ tests, 0 failures)
  - [ ] `classify` returns object with all 28 emotion labels as keys
  - [ ] Per-emotion scores between 0 and 1 (raw model probabilities)
  - [ ] Graceful degradation returns defaults when model throws
  - [ ] No direct import of `@xenova/transformers`

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Classifier returns 28 emotion scores from mocked pipeline
    Tool: Bash (bun test)
    Preconditions: Types from Task 1 available
    Steps:
      1. Create mock loadModel returning fake pipeline that maps to known scores
      2. Call classify("This is a great idea, I love it!")
      3. Assert: result has exactly 28 keys matching EMOTION_LABELS
      4. Assert: all per-emotion values are numbers between 0 and 1 (raw probabilities)
      5. Assert: loadModel called exactly once (lazy init)
    Expected Result: 28 emotion scores returned, mock called once
    Failure Indicators: Missing labels, values outside 0-1, multiple model loads
    Evidence: .sisyphus/evidence/task-3-classifier-happy.txt

  Scenario: Classifier degrades gracefully when model fails
    Tool: Bash (bun test)
    Preconditions: Mock loadModel that throws Error("model unavailable")
    Steps:
      1. Create classifier with failing loadModel
      2. Call classify("any text")
      3. Assert: does NOT throw
      4. Assert: returns DEFAULT_EMOTION_SCORES
      5. Assert: isReady() returns false
    Expected Result: Default scores returned, no exception propagated
    Failure Indicators: Exception thrown, undefined return, isReady() returns true
    Evidence: .sisyphus/evidence/task-3-classifier-degradation.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add local tone classifier factory with go_emotions support`
  - Files: `src/infra/tone/tone-classifier.ts`, `src/infra/tone/tone-classifier.test.ts`
  - Pre-commit: `bun test src/infra/tone/tone-classifier.test.ts`

---

- [ ] 4. TonePreferenceTracker with IndexedDB persistence

  **What to do**:
  - RED: Write tests in `src/infra/tone/tone-preference-tracker.test.ts` asserting:
    - `record({type: 'positive', emotions: {...}, timestamp})` stores entry
    - `getEmotionScores(now)` returns weighted emotion preferences
    - Positive engagement increases emotion preference scores
    - Negative engagement decreases emotion preference scores
    - Exponential decay: entries older than half-life contribute ~50% weight
    - Default half-life is 90 days (`TONE_HALF_LIFE_MS`)
    - Empty tracker returns all-zero scores
    - `getEntries()` returns all recorded entries
    - Persistence: `save()` stores to IndexedDB, `load()` restores from IndexedDB
    - After load, getEmotionScores returns previously saved preferences
  - GREEN: Create `src/infra/tone/tone-preference-tracker.ts`:
    - Follow `FeedbackTracker` pattern from `src/infra/recommendation/feedback-tracker.ts`
    - `record(entry: TonePreferenceEntry)` — stores engagement + emotion pair
    - `getDecayedWeight(entry, now)` — exponential decay with 90-day half-life
    - `getEmotionScores(now)` — aggregates all entries with decay, returns `Record<string, number>`
    - `save(deps)` / `load(deps)` — IndexedDB persistence via injected deps
    - Positive entries contribute +weight, negative entries contribute -weight (per emotion, proportional to emotion score)
  - REFACTOR: Extract constants, ensure immutable return values

  **Must NOT do**:
  - Do NOT hardcode any emotion→quality mapping ("joy is good")
  - Do NOT merge with existing FeedbackTracker — this is a separate tracker
  - Do NOT import IndexedDB directly — use injected deps for persistence

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: New module with persistence, decay math, and DI pattern
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 5, 6, 7, 8, 9)
  - **Blocks**: Tasks 11, 16
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/feedback-tracker.ts:1-40` — EXACT pattern to follow: exponential decay, record/getScores pattern, positive/negative signed weights
  - `src/infra/recommendation/feedback-tracker.ts:20-23` — `getDecayedWeight` formula: `Math.pow(0.5, ageMs / HALF_LIFE_MS)`

  **API/Type References**:
  - `src/infra/tone/types.ts` (Task 1) — `TonePreferenceEntry`, `EmotionScores`

  **WHY Each Reference Matters**:
  - FeedbackTracker is the model to replicate — same decay math but with emotions instead of topics, and IndexedDB persistence added

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/tone-preference-tracker.test.ts` → PASS (8+ tests)
  - [ ] Half-life is 90 days (configurable)
  - [ ] Positive engagement increases scores, negative decreases
  - [ ] Empty tracker returns all-zero scores
  - [ ] Persistence round-trips correctly (save → load → same scores)

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Preferences accumulate from engagement signals
    Tool: Bash (bun test)
    Preconditions: Tracker instantiated with mock IndexedDB deps
    Steps:
      1. Record positive engagement with emotions {joy: 0.8, curiosity: 0.6}
      2. Record positive engagement with emotions {curiosity: 0.9, approval: 0.5}
      3. Record negative engagement with emotions {anger: 0.7}
      4. Call getEmotionScores(now)
      5. Assert: curiosity > 0 (two positive signals)
      6. Assert: joy > 0 (one positive signal)
      7. Assert: anger < 0 (one negative signal)
    Expected Result: Positive emotions have positive scores, negative have negative
    Failure Indicators: Wrong sign on any emotion, zero when should be non-zero
    Evidence: .sisyphus/evidence/task-4-preference-accumulation.txt

  Scenario: Decay reduces old entries' influence
    Tool: Bash (bun test)
    Preconditions: Tracker with configurable half-life
    Steps:
      1. Record entry at timestamp 0 with emotions {joy: 1.0}
      2. Call getEmotionScores(HALF_LIFE_MS) — one half-life later
      3. Assert: joy score is approximately 50% of original weight
      4. Call getEmotionScores(2 * HALF_LIFE_MS) — two half-lives later
      5. Assert: joy score is approximately 25% of original weight
    Expected Result: Scores decay by 50% each half-life period
    Failure Indicators: Scores don't decay, wrong decay rate
    Evidence: .sisyphus/evidence/task-4-preference-decay.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add tone preference tracker with exponential decay and persistence`
  - Files: `src/infra/tone/tone-preference-tracker.ts`, `src/infra/tone/tone-preference-tracker.test.ts`
  - Pre-commit: `bun test src/infra/tone/tone-preference-tracker.test.ts`

---

- [ ] 5. ToneProfile persistence (wire loadProfile/saveProfile)

  **What to do**:
  - RED: Write tests asserting:
    - `createToneProfileStorage(deps)` returns `{ load, save }` functions
    - `save(profile)` serializes ToneProfile to storage via deps
    - `load()` deserializes and returns ToneProfile, or undefined if not stored
    - Round-trip: save then load returns equivalent profile
  - GREEN: Create `src/infra/tone/tone-profile-storage.ts`:
    - Uses injected storage deps (IndexedDB via `emotionPreferences` store)
    - `save(profile: ToneProfile)` — stores under key `'currentProfile'`
    - `load()` — retrieves and returns `ToneProfile | undefined`
  - This resolves the stubbed `loadProfile: async () => undefined` and `saveProfile: async () => {}` in `auto-interactions/index.ts`

  **Must NOT do**:
  - Do NOT use chrome.storage.local — use IndexedDB via deps
  - Do NOT modify auto-interactions/index.ts yet (that's Task 14)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Simple storage adapter, small module
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 6, 7, 8, 9)
  - **Blocks**: Task 14
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/features/auto-interactions/index.ts:79-80` — The stubs being replaced: `loadProfile: async () => undefined`, `saveProfile: async () => {}`
  - `src/infra/storage/state-store.ts` — Existing storage patterns in the codebase

  **API/Type References**:
  - `src/infra/tone/types.ts` (Task 1) — `ToneProfile` interface

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/tone-profile-storage.test.ts` → PASS
  - [ ] Round-trip (save → load) preserves ToneProfile exactly
  - [ ] load() returns undefined when nothing stored

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: ToneProfile round-trips through storage
    Tool: Bash (bun test)
    Preconditions: Mock IndexedDB deps
    Steps:
      1. Create profile with formality='casual', emotions={joy: 0.8, curiosity: 0.6}
      2. Call save(profile)
      3. Call load()
      4. Assert: returned profile deep-equals original
    Expected Result: Profile survives serialization round-trip
    Failure Indicators: Missing fields, changed values, undefined return
    Evidence: .sisyphus/evidence/task-5-profile-persistence.txt

  Scenario: load() returns undefined when empty
    Tool: Bash (bun test)
    Preconditions: Empty mock storage
    Steps:
      1. Call load() without saving anything
      2. Assert: returns undefined (not null, not default profile)
    Expected Result: undefined returned for empty store
    Failure Indicators: Throws error, returns null, returns default profile
    Evidence: .sisyphus/evidence/task-5-empty-load.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add ToneProfile storage implementation`
  - Files: `src/infra/tone/tone-profile-storage.ts`, `src/infra/tone/tone-profile-storage.test.ts`
  - Pre-commit: `bun test src/infra/tone/tone-profile-storage.test.ts`

---

- [ ] 6. Emotion mapping utilities

  **What to do**:
  - RED: Write tests in `src/infra/tone/emotion-mapper.test.ts` asserting:
    - `deriveFormality(emotions)` → 'formal' when `neutral` is dominant (>0.5), 'casual' when strong emotions present, 'mixed' otherwise
    - `deriveSentiment(emotions)` → 'positive' when positive emotions dominate (joy, admiration, approval, gratitude, love, optimism, excitement, amusement, caring, pride, relief), 'critical' when negative dominate (anger, annoyance, disappointment, disapproval, disgust, sadness, fear, grief, remorse), 'neutral' otherwise
    - `deriveVerbosity(text)` → 'concise' when avg sentence length < 15 words, 'detailed' when > 25, 'mixed' otherwise
    - `extractDominantEmotions(emotions, topK=3)` → returns top K emotion labels sorted by score descending
    - `buildToneProfile(emotions, text)` → returns full `ToneProfile` with derived fields + raw emotions + dominant emotions
  - GREEN: Create `src/infra/tone/emotion-mapper.ts` with pure functions
  - REFACTOR: Extract emotion category constants (POSITIVE_EMOTIONS, NEGATIVE_EMOTIONS)

  **Must NOT do**:
  - Do NOT assign quality value to emotions — these are pure categorization functions
  - Do NOT import ML dependencies

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Pure functions, no side effects, straightforward logic
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 5, 7, 8, 9)
  - **Blocks**: Task 10
  - **Blocked By**: Task 1

  **References**:

  **API/Type References**:
  - `src/infra/tone/types.ts` (Task 1) — `EmotionScores`, `ToneProfile`, `EMOTION_LABELS`
  - `src/features/auto-interactions/tone-profiler.ts:1-6` — Current ToneProfile formality/verbosity/sentiment values to preserve

  **External References**:
  - go_emotions label categories: admiration/amusement/approval/caring/desire/excitement/gratitude/joy/love/optimism/pride/relief = POSITIVE; anger/annoyance/disappointment/disapproval/disgust/embarrassment/fear/grief/nervousness/remorse/sadness = NEGATIVE; confusion/curiosity/realization/surprise/neutral = AMBIGUOUS

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/emotion-mapper.test.ts` → PASS (10+ tests)
  - [ ] Formality derivation works for clear formal and casual texts
  - [ ] Sentiment derivation correctly maps positive/negative emotion groups
  - [ ] Verbosity uses text metrics, not emotions
  - [ ] `buildToneProfile` composes all derivations correctly

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Derives correct formality from emotion scores
    Tool: Bash (bun test)
    Steps:
      1. Call deriveFormality({neutral: 0.8, joy: 0.05, ...rest near 0})
      2. Assert: returns 'formal'
      3. Call deriveFormality({excitement: 0.7, joy: 0.6, neutral: 0.1, ...})
      4. Assert: returns 'casual'
    Expected Result: High neutral→formal, high emotion→casual
    Evidence: .sisyphus/evidence/task-6-formality-mapping.txt

  Scenario: Derives correct sentiment from emotion groups
    Tool: Bash (bun test)
    Steps:
      1. Call deriveSentiment({joy: 0.7, admiration: 0.5, anger: 0.1, ...})
      2. Assert: returns 'positive'
      3. Call deriveSentiment({anger: 0.6, disgust: 0.4, joy: 0.05, ...})
      4. Assert: returns 'critical'
    Expected Result: Positive emotions→positive, negative→critical
    Evidence: .sisyphus/evidence/task-6-sentiment-mapping.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add emotion-to-profile mapping utilities`
  - Files: `src/infra/tone/emotion-mapper.ts`, `src/infra/tone/emotion-mapper.test.ts`
  - Pre-commit: `bun test src/infra/tone/emotion-mapper.test.ts`

---

- [ ] 7. ContentItemTracker add extractEmotions dependency

  **What to do**:
  - RED: Extend tests in `src/infra/engagement/content-item-tracker.test.ts`:
    - `ContentItemTrackerDeps` now has `extractEmotions: (text: string) => Promise<EmotionScores>`
    - `onPositiveEngagement` callback receives `ContentItem` with populated `emotions` field
    - `onNegativeEngagement` callback receives `ContentItem` with populated `emotions` field
    - When `extractEmotions` throws, engagement still fires (emotions field is empty/default)
    - `extractEmotions` is called alongside `extractTopics` (not merged into one function)
  - GREEN: Update `src/infra/engagement/content-item-tracker.ts`:
    - Add `extractEmotions: (text: string) => Promise<EmotionScores>` to `ContentItemTrackerDeps`
    - Add `emotions: EmotionScores` to `ContentItem` interface (defaulting to empty)
    - In `ensureTopics`, add parallel `ensureEmotions` (similar pattern)
    - In `handleLeaveViewport` and `handleClick`, ensure emotions are populated before callback
    - Graceful degradation: if extractEmotions fails, proceed with empty emotions
  - REFACTOR: Ensure extractTopics and extractEmotions run in parallel (Promise.all)

  **Must NOT do**:
  - Do NOT merge extractEmotions into extractTopics — they must be separate deps
  - Do NOT make engagement callbacks dependent on successful emotion extraction
  - Do NOT change the topic extraction behavior

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Modifying existing module with parallel async flows and error handling
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 5, 6, 8, 9)
  - **Blocks**: Task 16
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/infra/engagement/content-item-tracker.ts:37-45` — `ensureTopics` pattern to follow for `ensureEmotions`
  - `src/infra/engagement/content-item-tracker.ts:9-14` — `ContentItemTrackerDeps` interface to extend
  - `src/infra/engagement/content-item-tracker.test.ts` — Existing test structure to extend

  **API/Type References**:
  - `src/infra/tone/types.ts` (Task 1) — `EmotionScores` type to add to ContentItem

  **WHY Each Reference Matters**:
  - `ensureTopics` is the exact parallel for `ensureEmotions` — same lazy-extract + dedup guard pattern
  - ContentItemTrackerDeps shows the injection pattern to follow for the new dep

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/engagement/content-item-tracker.test.ts` → PASS (all existing + new tests)
  - [ ] `extractEmotions` is separate from `extractTopics`
  - [ ] Engagement callbacks receive ContentItem with emotions field
  - [ ] Emotion extraction failure doesn't block engagement

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Engagement callbacks include emotion data
    Tool: Bash (bun test)
    Preconditions: Mock extractEmotions returning {joy: 0.8, curiosity: 0.5}
    Steps:
      1. Create tracker with mock extractEmotions
      2. Simulate content item entering viewport, dwell > 3s, then leaving
      3. Assert: onPositiveEngagement called with item.emotions = {joy: 0.8, curiosity: 0.5}
    Expected Result: Emotions populated on engagement callback
    Evidence: .sisyphus/evidence/task-7-engagement-emotions.txt

  Scenario: Emotion extraction failure doesn't block engagement
    Tool: Bash (bun test)
    Preconditions: Mock extractEmotions that throws Error("model not ready")
    Steps:
      1. Create tracker with failing extractEmotions
      2. Simulate positive engagement (dwell > 3s)
      3. Assert: onPositiveEngagement still called
      4. Assert: item.emotions is empty/default (not undefined)
    Expected Result: Engagement fires despite emotion failure
    Evidence: .sisyphus/evidence/task-7-emotion-degradation.txt
  ```

  **Commit**: YES
  - Message: `feat(engagement): add extractEmotions dependency to ContentItemTracker`
  - Files: `src/infra/engagement/content-item-tracker.ts`, `src/infra/engagement/content-item-tracker.test.ts`
  - Pre-commit: `bun test src/infra/engagement/content-item-tracker.test.ts`

---

- [ ] 8. HistoryEntry and Candidate type enrichment

  **What to do**:
  - RED: Write/extend tests asserting:
    - `HistoryEntry` interface has optional `emotions?: Record<string, number>`
    - `Candidate` interface has optional `emotions?: Record<string, number>`
    - Existing code that creates HistoryEntry/Candidate without emotions still compiles (optional field)
  - GREEN: Update `src/infra/recommendation/candidate-gen.ts`:
    - Add `emotions?: Record<string, number>` to `HistoryEntry` interface
    - Add `emotions?: Record<string, number>` to `Candidate` interface
  - Verify no existing tests break (fields are optional)

  **Must NOT do**:
  - Do NOT make emotions required — must be backward compatible
  - Do NOT change CandidateGenerator logic yet (Task 12 handles that)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Adding optional fields to interfaces, minimal logic change
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 5, 6, 7, 9)
  - **Blocks**: Tasks 11, 12
  - **Blocked By**: Task 1

  **References**:

  **API/Type References**:
  - `src/infra/recommendation/candidate-gen.ts:2-28` — HistoryEntry and Candidate interfaces to extend

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/recommendation/` → PASS (no regressions)
  - [ ] `HistoryEntry.emotions` is optional
  - [ ] `Candidate.emotions` is optional

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Existing recommendation tests pass with optional emotions field
    Tool: Bash (bun test)
    Preconditions: HistoryEntry and Candidate extended
    Steps:
      1. Run: bun test src/infra/recommendation/
      2. Assert: all existing tests still pass (0 failures)
    Expected Result: No regressions from optional field addition
    Evidence: .sisyphus/evidence/task-8-type-enrichment.txt
  ```

  **Commit**: YES (groups with Task 12)
  - Message: `feat(recommendation): add optional emotions field to HistoryEntry and Candidate`
  - Files: `src/infra/recommendation/candidate-gen.ts`
  - Pre-commit: `bun test src/infra/recommendation/`

---

- [ ] 9. ReplyGenerator prompt template update

  **What to do**:
  - RED: Update tests in `src/features/auto-interactions/auto-interactions.test.ts` (ReplyGenerator section):
    - `ToneProfile` in test fixtures updated: remove `commonPhrases`, add `emotions` and `dominantEmotions`
    - LLM prompt now includes dominant emotion labels instead of commonPhrases
    - Verify the system prompt references emotions (e.g., "dominant emotions: curiosity (0.8), joy (0.5)")
  - GREEN: Update `src/features/auto-interactions/reply-generator.ts`:
    - `GenerateReplyParams.toneProfile` uses new ToneProfile (with emotions)
    - No logic change — just the type
  - Update `src/features/auto-interactions/index.ts` prompt template (lines 89-94):
    - Change from `"Generate a reply matching this tone profile: ${JSON.stringify(toneProfile)}"` to include dominant emotions in a human-readable format
    - E.g., `"Generate a reply matching this tone: ${formality}, ${sentiment}. Dominant emotions: ${dominantEmotions.map(e => e.label).join(', ')}. Platform: ${platform}."`

  **Must NOT do**:
  - Do NOT change ReplyGenerator class logic — only the type and prompt template
  - Do NOT remove the LLM call for reply generation (only tone ANALYSIS is local)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Prompt template change and type update, no new logic
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 5, 6, 7, 8)
  - **Blocks**: Task 14
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/features/auto-interactions/index.ts:89-94` — Current prompt template to update
  - `src/features/auto-interactions/reply-generator.ts:4-10` — ReplyGeneratorDeps interface with ToneProfile

  **API/Type References**:
  - `src/infra/tone/types.ts` (Task 1) — New ToneProfile shape

  **Test References**:
  - `src/features/auto-interactions/auto-interactions.test.ts:190-195` — Existing ToneProfile fixtures to update (remove commonPhrases, add emotions/dominantEmotions)

  **Acceptance Criteria**:
  - [ ] `bun test src/features/auto-interactions/auto-interactions.test.ts` → ReplyGenerator tests PASS
  - [ ] No `commonPhrases` in test fixtures
  - [ ] Prompt includes dominant emotion labels

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Reply prompt includes emotion data
    Tool: Bash (bun test)
    Preconditions: Updated ToneProfile fixtures
    Steps:
      1. Create ReplyGenerator with mock LLM
      2. Call generate with toneProfile containing emotions {curiosity: 0.8, joy: 0.5}
      3. Assert: mock LLM received system prompt containing "curiosity" and "joy"
      4. Assert: system prompt does NOT contain "commonPhrases"
    Expected Result: Emotion labels appear in LLM prompt
    Evidence: .sisyphus/evidence/task-9-reply-prompt.txt
  ```

  **Commit**: YES
  - Message: `feat(auto-interactions): update reply prompt to use emotion-enriched ToneProfile`
  - Files: `src/features/auto-interactions/reply-generator.ts`, `src/features/auto-interactions/auto-interactions.test.ts`
  - Pre-commit: `bun test src/features/auto-interactions/auto-interactions.test.ts`

---

- [ ] 10. ToneProfiler rewrite to use local classifier

  **What to do**:
  - RED: Rewrite tests in tone-profiler section of `auto-interactions.test.ts`:
    - `ToneProfilerDeps` no longer has `llmAnalyzeTone` — replaced with `classifyTone: (text: string) => Promise<EmotionScores>`
    - `refresh(texts)` runs classifier on each text, aggregates emotions, builds ToneProfile via emotion mapper
    - `refresh([])` returns existing profile or DEFAULT (unchanged behavior)
    - Profile merging works with new emotion-based ToneProfile
    - No LLM call made during refresh
  - GREEN: Rewrite `src/features/auto-interactions/tone-profiler.ts`:
    - Replace `ToneProfilerDeps.llmAnalyzeTone` with `classifyTone: (text: string) => Promise<EmotionScores>`
    - Add `buildProfile: (emotions: EmotionScores, text: string) => ToneProfile` dep (from emotion-mapper)
    - `refresh(texts)`: classify each text → average emotions → build ToneProfile → save
    - Update `mergeProfiles` to merge emotion scores (average or exponential blend)
  - REFACTOR: Remove all JSON parsing logic (no longer parsing LLM JSON response)

  **Must NOT do**:
  - Do NOT keep `llmAnalyzeTone` as a fallback — fully local
  - Do NOT call sendMessage('requestCompletion') for tone
  - Do NOT change the public API shape of ToneProfiler (refresh, constructor)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Rewiring existing module with new dependencies, merging logic changes
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 11, 12, 13)
  - **Blocks**: Task 14
  - **Blocked By**: Tasks 3, 6

  **References**:

  **Pattern References**:
  - `src/features/auto-interactions/tone-profiler.ts:1-61` — Current implementation to rewrite (keep class structure, replace LLM dep with classifier dep)
  - `src/features/auto-interactions/tone-profiler.ts:38-60` — Current `mergeProfiles` function to evolve for emotion-based merging

  **API/Type References**:
  - `src/infra/tone/types.ts` (Task 1) — New ToneProfile, EmotionScores
  - `src/infra/tone/tone-classifier.ts` (Task 3) — `classify(text)` interface
  - `src/infra/tone/emotion-mapper.ts` (Task 6) — `buildToneProfile(emotions, text)` function

  **Test References**:
  - `src/features/auto-interactions/auto-interactions.test.ts:48-150` — ToneProfiler test section to rewrite

  **Acceptance Criteria**:
  - [ ] `bun test src/features/auto-interactions/auto-interactions.test.ts` → ToneProfiler tests PASS
  - [ ] No `llmAnalyzeTone` in ToneProfilerDeps
  - [ ] `classifyTone` dep is called instead
  - [ ] ToneProfile output has `emotions` and `dominantEmotions`, no `commonPhrases`

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: ToneProfiler uses local classifier instead of LLM
    Tool: Bash (bun test)
    Preconditions: Mock classifyTone returning known emotion scores
    Steps:
      1. Create ToneProfiler with mock classifyTone (no llmAnalyzeTone)
      2. Call refresh(["Great work on this PR!"])
      3. Assert: classifyTone called with "Great work on this PR!"
      4. Assert: returned ToneProfile has emotions field populated
      5. Assert: no sendMessage('requestCompletion') call made
    Expected Result: Local classification, no LLM call
    Evidence: .sisyphus/evidence/task-10-local-profiler.txt

  Scenario: ToneProfiler handles empty texts gracefully
    Tool: Bash (bun test)
    Steps:
      1. Call refresh([])
      2. Assert: classifyTone NOT called
      3. Assert: returns existing or default profile
    Expected Result: No classification for empty input
    Evidence: .sisyphus/evidence/task-10-empty-texts.txt
  ```

  **Commit**: YES
  - Message: `feat(auto-interactions): rewrite ToneProfiler to use local classifier`
  - Files: `src/features/auto-interactions/tone-profiler.ts`, `src/features/auto-interactions/auto-interactions.test.ts`
  - Pre-commit: `bun test src/features/auto-interactions/auto-interactions.test.ts`

---

- [ ] 11. RecommendationScorer toneScore + formula update

  **What to do**:
  - RED: Update/extend tests in `src/infra/recommendation/engine.test.ts` and create `src/infra/recommendation/scorer.test.ts` if not existing:
    - `ScoredCandidate` now has `toneScore: number`
    - `ScorerDeps` now has `computeToneScore: (candidate: Candidate) => Promise<number>`
    - `SCORER_VERSION === 3` (bumped from 2)
    - Old checkpoints (version 2) are discarded and re-scored
    - Formula: `totalScore = 0.40 * relevanceScore + 0.20 * recencyScore + 0.20 * engagementPrediction + 0.20 * toneScore`
    - `toneScore` uses cosine similarity in [-1, 1] (not normalized to [0, 1])
    - When `computeToneScore` returns 0 (no data), total score still valid
    - When candidate has no emotions, toneScore defaults to 0
  - GREEN: Update `src/infra/recommendation/scorer.ts`:
    - Add `toneScore: number` to `ScoredCandidate`
    - Add `computeToneScore: (candidate: Candidate) => Promise<number>` to `ScorerDeps`
    - Bump `SCORER_VERSION` to 3
    - Compute toneScore in scoring loop (cosine similarity, range [-1, 1])
    - Update formula: `0.40 * relevanceScore + 0.20 * recencyScore + 0.20 * engagementPrediction + 0.20 * toneScore`
    - Note: toneScore range [-1, 1] means tone mismatch can actively penalize candidates (negative contribution)
  - REFACTOR: Extract weight constants for readability

  **Must NOT do**:
  - Do NOT remove or rename `llmScore` field (leave it as-is, still 0)
  - Do NOT change recencyScore or engagementPrediction computation
  - Do NOT implement `computeToneScore` logic here — it's injected via deps
  - Do NOT hardcode emotion→quality mapping inside scorer

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Core scoring formula change with checkpoint invalidation, must verify no regression
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 10, 12, 13)
  - **Blocks**: Task 16
  - **Blocked By**: Tasks 4, 8

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/scorer.ts:34-94` — Current scorer to modify (add toneScore computation + formula change)
  - `src/infra/recommendation/scorer.ts:28` — `SCORER_VERSION = 2` to bump to 3
  - `src/infra/recommendation/scorer.ts:61-64` — Current formula to update

  **API/Type References**:
  - `src/infra/recommendation/candidate-gen.ts` (Task 8) — Candidate with optional emotions
  - `src/infra/tone/tone-preference-tracker.ts` (Task 4) — TonePreferenceTracker.getEmotionScores for computing toneScore

  **Test References**:
  - `src/infra/recommendation/engine.test.ts` — Existing integration tests that use ScoredCandidate shape

  **WHY Each Reference Matters**:
  - scorer.ts is the exact file being modified — the formula at lines 61-64 is the critical change point
  - SCORER_VERSION bump invalidates all existing checkpoints — tests must verify this

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/recommendation/` → PASS (all existing + new tests)
  - [ ] `SCORER_VERSION === 3`
  - [ ] `ScoredCandidate` has `toneScore` field
  - [ ] Formula weights sum to 1.0 (0.40 + 0.20 + 0.20 + 0.20)
  - [ ] Old version-2 checkpoints are discarded

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Scorer computes toneScore and integrates into totalScore
    Tool: Bash (bun test)
    Preconditions: Mock computeToneScore returning 0.8
    Steps:
      1. Create scorer with mock computeToneScore
      2. Score candidates with known relevance/recency/engagement
      3. Assert: toneScore field is 0.8 on scored candidate
      4. Assert: totalScore = 0.40*relevance + 0.20*recency + 0.20*engagement + 0.20*0.8
    Expected Result: toneScore correctly weighted in totalScore
    Evidence: .sisyphus/evidence/task-11-scorer-tone.txt

  Scenario: Old checkpoints (version 2) are discarded
    Tool: Bash (bun test)
    Preconditions: Mock getCheckpoint returning version:2 checkpoint
    Steps:
      1. Create scorer, call score() with candidates
      2. Assert: old checkpoint ignored (scoring starts from scratch)
      3. Assert: new checkpoint saved with version:3
    Expected Result: Version-2 checkpoints discarded cleanly
    Evidence: .sisyphus/evidence/task-11-checkpoint-invalidation.txt

  Scenario: toneScore defaults to 0 when no emotion data
    Tool: Bash (bun test)
    Preconditions: Mock computeToneScore returning 0
    Steps:
      1. Score candidates with computeToneScore returning 0
      2. Assert: toneScore is 0
      3. Assert: totalScore = 0.40*relevance + 0.20*recency + 0.20*engagement + 0
    Expected Result: Valid total score even without tone data
    Evidence: .sisyphus/evidence/task-11-no-tone-data.txt
  ```

  **Commit**: YES
  - Message: `feat(recommendation): add toneScore to scorer formula (v3)`
  - Files: `src/infra/recommendation/scorer.ts`, `src/infra/recommendation/engine.test.ts`
  - Pre-commit: `bun test src/infra/recommendation/`

---

- [ ] 12. CandidateGenerator carries emotion data

  **What to do**:
  - RED: Extend tests in candidate-gen tests:
    - When `HistoryEntry` has `emotions`, `Candidate` carries them through
    - When `HistoryEntry` lacks `emotions`, `Candidate.emotions` is undefined
  - GREEN: Update `src/infra/recommendation/candidate-gen.ts`:
    - In `generate()`, when creating Candidate from HistoryEntry, copy `emotions` field
    - For trending items (no emotion data), `emotions` remains undefined
  - REFACTOR: Minimal change — just pass through the optional field

  **Must NOT do**:
  - Do NOT run tone classification in CandidateGenerator — it receives pre-computed data
  - Do NOT make emotions required

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single field pass-through, minimal logic change
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 10, 11, 13)
  - **Blocks**: Task 16
  - **Blocked By**: Task 8

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/candidate-gen.ts:74-88` — Where candidates are created from history entries — add `emotions: entry.emotions` here

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/recommendation/` → PASS
  - [ ] Candidate carries emotions from HistoryEntry when present

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Emotions pass through from history to candidates
    Tool: Bash (bun test)
    Steps:
      1. Provide HistoryEntry with emotions: {joy: 0.8}
      2. Generate candidates
      3. Assert: resulting Candidate has emotions: {joy: 0.8}
    Expected Result: Emotion data preserved in pipeline
    Evidence: .sisyphus/evidence/task-12-candidate-emotions.txt
  ```

  **Commit**: YES (groups with Task 8)
  - Message: `feat(recommendation): pass emotion data through candidate pipeline`
  - Files: `src/infra/recommendation/candidate-gen.ts`
  - Pre-commit: `bun test src/infra/recommendation/`

---

- [ ] 13. Tone worker in offscreen document

  **What to do**:
  - RED: Write tests in `src/infra/tone/tone-worker.test.ts`:
    - Worker message protocol: `{type: 'classify', id, text}` → `{type: 'result', id, emotions}` or `{type: 'error', id, message}`
    - Model loaded on first request (lazy init)
    - Subsequent requests reuse loaded model
    - Error responses include message string
  - GREEN: Create `src/infra/tone/tone-worker.ts`:
    - Follow `src/infra/embedding/embedding-worker.ts` message pattern
    - Imports `@xenova/transformers` pipeline
    - Loads `SamLowe/roberta-base-go_emotions` with `quantized: true` option
    - `onmessage`: receives classify request → runs pipeline → posts result
    - Error handling: catches and posts error response
  - This worker will be spawned by the offscreen document (Task 15)

  **Must NOT do**:
  - Do NOT import this from service worker context
  - Do NOT share pipeline with embedding worker
  - Do NOT block on model download (use progress callbacks for logging)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Worker setup with ML model loading, async messaging pattern
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 10, 11, 12)
  - **Blocks**: Task 15
  - **Blocked By**: Task 3

  **References**:

  **Pattern References**:
  - `src/infra/embedding/embedding-worker.ts:1-65` — EXACT worker pattern to follow: declare module, message types, lazy pipeline load, onmessage handler, error handling
  - `src/infra/embedding/embedding-worker.ts:40-44` — `loadPipeline()` lazy-load pattern to replicate for classification

  **External References**:
  - Classification pipeline: `pipeline('text-classification', 'SamLowe/roberta-base-go_emotions', { quantized: true })`
  - Returns: `(text, {top_k: null}) => [{label: string, score: number}, ...]` for all 28 emotions

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/tone-worker.test.ts` → PASS
  - [ ] Worker responds with all 28 emotion labels
  - [ ] Error response includes message string
  - [ ] Model loaded once (singleton pattern)

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Worker classifies text and returns emotion scores
    Tool: Bash (bun test)
    Preconditions: Mock @xenova/transformers pipeline
    Steps:
      1. Send classify message: {type: 'classify', id: '1', text: 'I love this!'}
      2. Assert: response type is 'result'
      3. Assert: response emotions has 28 keys
      4. Assert: all per-emotion values are numbers between 0 and 1 (raw probabilities)
    Expected Result: 28 emotion scores returned via worker protocol
    Evidence: .sisyphus/evidence/task-13-worker-classify.txt

  Scenario: Worker handles model loading failure
    Tool: Bash (bun test)
    Preconditions: Mock pipeline that throws on load
    Steps:
      1. Send classify message
      2. Assert: response type is 'error'
      3. Assert: response message is non-empty string
    Expected Result: Error message returned, no crash
    Evidence: .sisyphus/evidence/task-13-worker-error.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add web worker for go_emotions classification`
  - Files: `src/infra/tone/tone-worker.ts`, `src/infra/tone/tone-worker.test.ts`
  - Pre-commit: `bun test src/infra/tone/tone-worker.test.ts`

---

- [ ] 14. Auto-interactions module rewrite

  **What to do**:
  - RED: Update `src/features/auto-interactions/auto-interactions.test.ts` (module wiring section):
    - `mount()` creates ToneProfiler with `classifyTone` dep (not `llmAnalyzeTone`)
    - `mount()` creates ToneProfiler with real `loadProfile`/`saveProfile` deps (not stubs)
    - Click handler flow: classifyTone → buildToneProfile → generate reply with LLM
    - No `sendMessage('requestCompletion')` call for tone analysis
    - `sendMessage('requestCompletion')` is called ONLY for reply generation
    - `extractJsonFromLlm` is NOT imported (no JSON parsing needed for tone)
  - GREEN: Update `src/features/auto-interactions/index.ts`:
    - Remove the LLM-based `llmAnalyzeTone` function (lines 55-78)
    - Replace with `classifyTone` that calls the local tone classifier (via sendMessage to offscreen)
    - Wire `loadProfile`/`saveProfile` to actual storage (using tone-profile-storage from Task 5)
    - Use `buildToneProfile` from emotion-mapper (Task 6) to construct ToneProfile from emotions
    - Remove `extractJsonFromLlm` import (line 4)
    - Keep ReplyGenerator and its LLM call intact (reply generation is still LLM-powered)
  - REFACTOR: Clean up unused imports

  **Must NOT do**:
  - Do NOT remove the LLM call for reply generation — only tone analysis goes local
  - Do NOT change the button injection or UI behavior
  - Do NOT add new platforms

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Significant rewiring of existing module with multiple dependency changes
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 4 (with Task 15)
  - **Blocks**: Task 16
  - **Blocked By**: Tasks 5, 9, 10

  **References**:

  **Pattern References**:
  - `src/features/auto-interactions/index.ts:49-104` — Current mount() function to rewrite
  - `src/features/auto-interactions/index.ts:54-78` — LLM-based tone analysis to REMOVE
  - `src/features/auto-interactions/index.ts:83-104` — ReplyGenerator setup to KEEP (LLM still used for replies)

  **API/Type References**:
  - `src/infra/tone/tone-classifier.ts` (Task 3) — classify interface
  - `src/infra/tone/emotion-mapper.ts` (Task 6) — buildToneProfile function
  - `src/infra/tone/tone-profile-storage.ts` (Task 5) — load/save functions
  - `src/features/auto-interactions/tone-profiler.ts` (Task 10) — Rewritten ToneProfiler

  **WHY Each Reference Matters**:
  - Lines 54-78 are the exact LLM call being removed — this is the primary change
  - Lines 83-104 must NOT be changed — verify reply generation is untouched
  - New deps from Tasks 3, 5, 6, 10 provide the replacements

  **Acceptance Criteria**:
  - [ ] `bun test src/features/auto-interactions/auto-interactions.test.ts` → ALL PASS
  - [ ] No `llmAnalyzeTone` in codebase
  - [ ] No `extractJsonFromLlm` import in auto-interactions/index.ts
  - [ ] `sendMessage('requestCompletion')` called only for reply generation, not tone
  - [ ] `loadProfile`/`saveProfile` are not stubs

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Auto-interactions uses local classifier for tone, LLM for reply
    Tool: Bash (bun test)
    Preconditions: Mocked classifyTone and sendMessage
    Steps:
      1. Mount auto-interactions module
      2. Simulate button click
      3. Assert: classifyTone was called (local tone analysis)
      4. Assert: sendMessage('requestCompletion') called exactly once (for reply only)
      5. Assert: sendMessage call has featureId 'auto-interactions'
      6. Assert: system prompt mentions emotions (not commonPhrases)
    Expected Result: Tone=local, Reply=LLM
    Evidence: .sisyphus/evidence/task-14-local-tone-llm-reply.txt

  Scenario: Profile is persisted after tone analysis
    Tool: Bash (bun test)
    Steps:
      1. Mount module with mock storage deps
      2. Trigger tone analysis via button click
      3. Assert: saveProfile was called with a ToneProfile containing emotions
    Expected Result: Profile saved to storage (not stubbed noop)
    Evidence: .sisyphus/evidence/task-14-profile-persisted.txt
  ```

  **Commit**: YES
  - Message: `feat(auto-interactions): replace LLM tone analysis with local classifier`
  - Files: `src/features/auto-interactions/index.ts`, `src/features/auto-interactions/auto-interactions.test.ts`
  - Pre-commit: `bun test src/features/auto-interactions/auto-interactions.test.ts`

---

- [ ] 15. Offscreen document wiring

  **What to do**:
  - RED: Extend tests in `src/infra/offscreen/offscreen-wiring.test.ts`:
    - Offscreen message handler supports `'offscreen:classifyTone'` message type
    - Returns emotion scores from tone worker
    - Error handling: returns default scores on worker failure
  - GREEN: Update `src/infra/offscreen/offscreen-wiring.ts`:
    - Add `'offscreen:classifyTone'` to `OffscreenMessage` union
    - Add handler that forwards to tone worker and returns results
    - Spawn tone worker on first classify request (lazy init)
  - Also update offscreen main.ts to initialize tone worker alongside embedder

  **Must NOT do**:
  - Do NOT modify the embedding pipeline
  - Do NOT load both models in the same thread — tone runs in its own web worker

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Adding message handler to existing wiring, follows established pattern
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 4 (with Task 14)
  - **Blocks**: Task 16
  - **Blocked By**: Task 13

  **References**:

  **Pattern References**:
  - `src/infra/offscreen/offscreen-wiring.ts:10-12` — OffscreenMessage union to extend
  - `src/infra/offscreen/offscreen-wiring.ts:40-54` — Message handler pattern to follow
  - `src/entrypoints/offscreen/main.ts` — Offscreen document initialization

  **API/Type References**:
  - `src/infra/tone/tone-worker.ts` (Task 13) — Worker message protocol

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/offscreen/offscreen-wiring.test.ts` → PASS
  - [ ] `classifyTone` message handled in offscreen
  - [ ] Tone worker spawned lazily

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: Offscreen handles classifyTone message
    Tool: Bash (bun test)
    Preconditions: Mocked tone worker
    Steps:
      1. Send offscreen message: {type: 'offscreen:classifyTone', data: {text: 'Hello!'}}
      2. Assert: tone worker receives classify request
      3. Assert: response contains emotion scores
    Expected Result: Message routed to tone worker, scores returned
    Evidence: .sisyphus/evidence/task-15-offscreen-tone.txt
  ```

  **Commit**: YES
  - Message: `feat(offscreen): add tone classification message handler and worker spawn`
  - Files: `src/infra/offscreen/offscreen-wiring.ts`, `src/infra/offscreen/offscreen-wiring.test.ts`, `src/entrypoints/offscreen/main.ts`
  - Pre-commit: `bun test src/infra/offscreen/`

---

- [ ] 16. Background handlers wiring

  **What to do**:
  - RED: Write/extend integration tests:
    - Background handler for `bufferEngagementEvent` now processes emotion data
    - Engagement events with emotions update TonePreferenceTracker
    - `computeToneScore` dependency is wired to RecommendationScorer
    - `computeToneScore` compares candidate emotions against user preferences (cosine similarity, range [-1, 1])
    - `extractEmotions` dependency is wired to ContentItemTracker via offscreen classify
    - New message type or extended `bufferEngagementEvent` carries emotion data
  - GREEN: Update `src/entrypoints/background/handlers.ts`:
    - Initialize TonePreferenceTracker with IndexedDB deps
    - Wire `extractEmotions` on ContentItemTracker: calls offscreen `classifyTone`
    - Wire `computeToneScore` on RecommendationScorer: loads user preferences, computes cosine similarity between candidate emotions and preferences, returns value in [-1, 1]
    - Extend engagement event processing to update TonePreferenceTracker when emotions present
    - Extend `bufferEngagementEvent` protocol to accept optional `emotions` field
  - REFACTOR: Keep handler functions focused; extract computeToneScore into helper

  **Must NOT do**:
  - Do NOT hardcode emotion→quality mapping — the `computeToneScore` function should be a pure preference-matching function (cosine similarity, range [-1, 1])
  - Do NOT load the go_emotions model in the service worker
  - Do NOT modify existing handler signatures for non-emotion features

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Central wiring point connecting 5+ modules, complex dependency graph, must verify integration
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 5 (sequential — depends on most tasks)
  - **Blocks**: F1-F4
  - **Blocked By**: Tasks 4, 7, 11, 14, 15

  **References**:

  **Pattern References**:
  - `src/entrypoints/background/handlers.ts` — Central wiring file. Look for existing patterns of:
    - How `onMessage('bufferEngagementEvent', ...)` is handled
    - How `scoreTopics` is wired to RecommendationScorer deps
    - How `LocalEmbedder` is initialized and injected
    - How offscreen messages are sent

  **API/Type References**:
  - `src/infra/tone/tone-preference-tracker.ts` (Task 4) — TonePreferenceTracker to initialize
  - `src/infra/engagement/content-item-tracker.ts` (Task 7) — extractEmotions dep to wire
  - `src/infra/recommendation/scorer.ts` (Task 11) — computeToneScore dep to wire
  - `src/infra/messaging/contracts.ts` — ProtocolMap to extend if needed for `bufferEngagementEvent`

  **WHY Each Reference Matters**:
  - handlers.ts is where all DI wiring happens — understanding existing patterns is critical for clean integration
  - Each referenced task provides one dep that needs wiring here

  **Acceptance Criteria**:
  - [ ] `bun test` → full suite PASS (0 regressions)
  - [ ] TonePreferenceTracker initialized on extension startup
  - [ ] Engagement events with emotions update TonePreferenceTracker
  - [ ] RecommendationScorer receives computeToneScore dep
  - [ ] ContentItemTracker receives extractEmotions dep
  - [ ] No tone model loaded in service worker

  **QA Scenarios (MANDATORY)**:
  ```
  Scenario: End-to-end: engagement event with emotions updates preferences
    Tool: Bash (bun test)
    Preconditions: Full handler setup with mocked offscreen
    Steps:
      1. Simulate bufferEngagementEvent with type:'positive', topics:['tech'], emotions:{curiosity:0.8}
      2. Assert: TonePreferenceTracker.record() called with positive + emotions
      3. Query getEmotionScores(now)
      4. Assert: curiosity preference is > 0
    Expected Result: Emotions flow from engagement to preferences
    Evidence: .sisyphus/evidence/task-16-e2e-engagement.txt

  Scenario: computeToneScore returns valid score for candidate
    Tool: Bash (bun test)
    Preconditions: Preferences with curiosity:+0.5, anger:-0.3
    Steps:
      1. Compute toneScore for candidate with emotions:{curiosity: 0.8, anger: 0.1}
      2. Assert: toneScore is a number between -1 and 1 (cosine similarity)
      3. Assert: score is higher than for candidate with emotions:{anger: 0.8, curiosity: 0.1}
    Expected Result: Candidates matching preferred tones score higher
    Evidence: .sisyphus/evidence/task-16-tone-scoring.txt

  Scenario: No tone model in service worker context
    Tool: Bash (bun test)
    Steps:
      1. Verify no import of @xenova/transformers in handlers.ts
      2. Verify extractEmotions routes through offscreen message
      3. Assert: tone classification happens via 'offscreen:classifyTone' message
    Expected Result: Model runs in offscreen only
    Evidence: .sisyphus/evidence/task-16-no-sw-model.txt
  ```

  **Commit**: YES
  - Message: `feat(handlers): wire tone classifier, preference tracker, and scorer integration`
  - Files: `src/entrypoints/background/handlers.ts`, `src/infra/messaging/contracts.ts`
  - Pre-commit: `bun test`

---

## Final Verification Wave (MANDATORY — after ALL implementation tasks)

> 4 review agents run in PARALLEL. ALL must APPROVE. Rejection → fix → re-run.

- [ ] F1. **Plan Compliance Audit** — `oracle`
  Read the plan end-to-end. For each "Must Have": verify implementation exists (read file, run command). For each "Must NOT Have": search codebase for forbidden patterns (e.g., `llmAnalyzeTone`, hardcoded emotion→quality maps, model imports in service worker). Check evidence files exist in .sisyphus/evidence/. Compare deliverables against plan.
  Output: `Must Have [N/N] | Must NOT Have [N/N] | Tasks [N/N] | VERDICT: APPROVE/REJECT`

- [ ] F2. **Code Quality Review** — `unspecified-high`
  Run `bun test`. Review all changed files for: `as any`/`@ts-ignore`, empty catches, console.log in prod, commented-out code, unused imports. Check AI slop: excessive comments, over-abstraction, generic names. Verify DI pattern consistency. Verify no direct `@xenova/transformers` imports outside worker files.
  Output: `Build [PASS/FAIL] | Tests [N pass/N fail] | Files [N clean/N issues] | VERDICT`

- [ ] F3. **Real Manual QA** — `unspecified-high`
  Start from clean state. Execute EVERY QA scenario from EVERY task — follow exact steps, capture evidence. Test cross-task integration: engagement → preferences → scoring pipeline. Test cold start (no model loaded). Test with empty preferences. Save to `.sisyphus/evidence/final-qa/`.
  Output: `Scenarios [N/N pass] | Integration [N/N] | Edge Cases [N tested] | VERDICT`

- [ ] F4. **Scope Fidelity Check** — `deep`
  For each task: read "What to do", read actual diff. Verify 1:1 — everything in spec was built (no missing), nothing beyond spec was built (no creep). Check "Must NOT do" compliance. Detect cross-task contamination. Flag unaccounted changes. Verify `llmScore` was NOT touched. Verify embedding pipeline was NOT touched.
  Output: `Tasks [N/N compliant] | Contamination [CLEAN/N issues] | Unaccounted [CLEAN/N files] | VERDICT`

---

## Commit Strategy

| After Task | Message | Key Files | Verification |
|------------|---------|-----------|--------------|
| 1 | `feat(tone): add core type definitions and emotion constants` | types.ts | bun test src/infra/tone/ |
| 2 | `feat(memory): add emotionPreferences store (DB v5)` | stores.ts | bun test src/infra/memory/ |
| 3 | `feat(tone): add local tone classifier factory` | tone-classifier.ts | bun test src/infra/tone/ |
| 4 | `feat(tone): add tone preference tracker with decay` | tone-preference-tracker.ts | bun test src/infra/tone/ |
| 5 | `feat(tone): add ToneProfile storage` | tone-profile-storage.ts | bun test src/infra/tone/ |
| 6 | `feat(tone): add emotion-to-profile mapping` | emotion-mapper.ts | bun test src/infra/tone/ |
| 7 | `feat(engagement): add extractEmotions to tracker` | content-item-tracker.ts | bun test src/infra/engagement/ |
| 8+12 | `feat(recommendation): add emotions to candidate pipeline` | candidate-gen.ts | bun test src/infra/recommendation/ |
| 9 | `feat(auto-interactions): update reply prompt for emotions` | reply-generator.ts | bun test src/features/auto-interactions/ |
| 10 | `feat(auto-interactions): rewrite ToneProfiler for local classifier` | tone-profiler.ts | bun test src/features/auto-interactions/ |
| 11 | `feat(recommendation): add toneScore to scorer (v3)` | scorer.ts | bun test src/infra/recommendation/ |
| 13 | `feat(tone): add web worker for go_emotions` | tone-worker.ts | bun test src/infra/tone/ |
| 14 | `feat(auto-interactions): replace LLM tone with local classifier` | index.ts | bun test src/features/auto-interactions/ |
| 15 | `feat(offscreen): add tone classification handler` | offscreen-wiring.ts | bun test src/infra/offscreen/ |
| 16 | `feat(handlers): wire full tone analysis pipeline` | handlers.ts | bun test |

---

## Success Criteria

### Verification Commands
```bash
# All tone infra tests pass
bun test src/infra/tone/                    # Expected: 30+ tests, 0 failures

# All auto-interactions tests pass (updated)
bun test src/features/auto-interactions/    # Expected: 15+ tests, 0 failures

# All recommendation tests pass (updated scorer)
bun test src/infra/recommendation/          # Expected: 20+ tests, 0 failures

# All engagement tests pass (updated tracker)
bun test src/infra/engagement/              # Expected: 10+ tests, 0 failures

# Full suite — no regressions
bun test                                    # Expected: ALL PASS
```

### Final Checklist
- [ ] All "Must Have" items present
- [ ] All "Must NOT Have" items absent
- [ ] All tests pass (`bun test` → 0 failures)
- [ ] No `llmAnalyzeTone` in codebase
- [ ] No `commonPhrases` in ToneProfile
- [ ] `SCORER_VERSION === 3`
- [ ] Scoring formula: `0.40r + 0.20rec + 0.20eng + 0.20tone`
- [ ] No `@xenova/transformers` import in service worker files
- [ ] TonePreferenceTracker persists to IndexedDB
- [ ] Graceful degradation when model not loaded (toneScore = 0)
