# Predictive Pre-load: Scoring Convergence & Topic Extraction Quality

## TL;DR

> **Quick Summary**: Replace the additive +1/-1 topic preference scoring (unbounded, no decay, can't detect habit changes) with EMA-based asymmetric exponential decay + CUSUM change-point detection. Simultaneously replace the crude word-frequency page topic extraction with a local-embedding clustering approach that costs zero API calls.
>
> **Deliverables**:
> - CUSUM change-point detector utility module
> - EMA-based asymmetric scoring in `topic-preference-store.ts`
> - CUSUM wiring in batch processor with persistent state
> - Standalone page topic extractor using ExtractionPlan content filtering + heuristic candidates + MiniLM embedding clustering
> - Full TDD test coverage for all changes
>
> **Estimated Effort**: Medium
> **Parallel Execution**: YES - 3 waves
> **Critical Path**: Task 1/2 (foundations) -> Task 3 (wire CUSUM) -> Task 6 (regression)

---

## Context

### Original Request
User identified two weaknesses in the predictive-preload feature:
1. **Noisy scoring**: Topic preference weights use additive +1/-1 with zero decay. Scores grow unbounded and can't detect when a user's interests shift (positive -> negative). User wanted a convergent series (like 1/n) to stabilize scores while still detecting habit changes.
2. **Noisy topics**: `extractPageTopics()` uses crude word-frequency on `document.body.textContent` (including nav, footer, ads). Top 8 tokens by count. No stopwords, no semantic understanding. User wanted a lighter approach using the local embedder rather than remote LLM calls.

### Interview Summary
**Key Discussions**:
- Traced the full signal flow: content-item-tracker -> bufferEngagementEvent -> preference-batch-processor -> topic-preference-store (IndexedDB)
- Discovered THREE separate scoring systems in the codebase — predictive-preload uses the weakest one (additive, no decay)
- User's 1/n idea was well-intentioned but backwards: it makes the nth signal matter less, slowing change detection. What's needed is the opposite: old signals matter less (exponential decay) + a separate alarm for trend direction change (CUSUM).
- User chose Option 2 for topics: heuristic candidates -> local MiniLM embedding -> cosine clustering -> deduped top 5. Zero API cost since model is already loaded.
- User chose asymmetric decay + CUSUM for scoring, internal-only effect (boost alpha when shift detected)
- User identified that signal-type-based alpha (positive=slow, negative=fast) only detects positive→negative shifts quickly — negative→positive recovery would be painfully slow. Corrected to direction-aware alpha: opposing signals (any direction change) use fast alpha, reinforcing signals use slow alpha.

**Research Findings**:
- `FeedbackTracker` already has exponential decay (`Math.pow(0.5, ageMs / HALF_LIFE_MS)`) but isn't wired into predictive-preload
- `UserEmbeddingBuilder` already has EMA with alpha=0.3 but operates on TopicVectors
- Production repos (DIM, stock-predictor, Polyseer) all use `exp(-daysSince/halfLife)` pattern
- CUSUM confirmed as simplest change-point detector for TypeScript (2 parameters, O(1) per update)
- Local model `all-MiniLM-L6-v2` (23MB) is already loaded in Web Worker for TopicPreferenceStore embeddings — can be reused at zero cost

### Metis Review
**Identified Gaps** (addressed):
- **Timestamp loss**: `adjustWeight(topic, delta)` drops event timestamps. RESOLVED: Use EMA which doesn't need timestamps — decay is implicit in sequential alpha-weighted updates.
- **Two topic extraction paths**: Path A (word-frequency for LLM context) vs Path B (LLM-based for engagement). RESOLVED: Only Path A is being replaced. Path B (contentTracker's LLM extraction) stays as-is.
- **CUSUM state persistence**: Needs to survive MV3 service worker restarts. RESOLVED: Persist to `chrome.storage.local` alongside event buffer.
- **CUSUM scope**: Per-topic vs global. RESOLVED: Global CUSUM — one instance tracking overall sentiment direction. When shift detected, temporarily boost alpha for all topics.
- **Weight magnitude change**: EMA bounds weights to ~[-1, 1] instead of unbounded. RESOLVED: Test fixtures already use weights in 0-2 range (`{ productivity: 0.8, ai: 1.2 }`). The LLM prompt works on relative differences, not absolute magnitude. No prompt change needed.
- **Missing testability**: `extractPageTopics()` is an unexported function inside 353-line `index.ts`. RESOLVED: Extract into standalone module.
- **ExtractionPlan ignored**: `extractPageTopics()` reads `document.body.textContent` despite `activePlan` being available. RESOLVED: Use `contentSelector`/`stripSelectors` for cleaner input.
- **Dedup merge semantics**: `insert()` merge does `bestRecord.weight + weight` (additive). RESOLVED: Change to EMA merge: `alpha * weight + (1-alpha) * bestRecord.weight`.
- **Embed failure fallback**: RESOLVED: Return empty array `[]`, let existing word-frequency serve as implicit fallback (the LLM prompt works without topics — they're optional context).

---

## Work Objectives

### Core Objective
Make predictive-preload's topic preferences converge to stable, bounded scores that adapt quickly when user interests change, and extract semantically meaningful page topics without remote LLM calls.

### Concrete Deliverables
- `src/infra/recommendation/cusum-detector.ts` — CUSUM utility module
- `src/infra/recommendation/cusum-detector.test.ts` — CUSUM tests
- Modified `src/infra/recommendation/topic-preference-store.ts` — EMA-based adjustWeight
- Modified `src/infra/recommendation/preference-batch-processor.ts` — CUSUM wiring + alpha boost
- `src/features/predictive-preload/page-topic-extractor.ts` — Standalone topic extraction module
- `src/features/predictive-preload/page-topic-extractor.test.ts` — Topic extraction tests
- Modified `src/features/predictive-preload/index.ts` — Wire new topic extractor
- Updated test files for changed semantics

### Definition of Done
- [ ] `bun test src/infra/recommendation/cusum-detector.test.ts` passes
- [ ] `bun test src/infra/recommendation/topic-preference-store.test.ts` passes
- [ ] `bun test src/infra/recommendation/preference-batch-processor.test.ts` passes
- [ ] `bun test src/features/predictive-preload/page-topic-extractor.test.ts` passes
- [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` passes
- [ ] No regression in adjacent feature tests

### Must Have
- EMA-based weight updates with direction-aware asymmetric alpha: ALPHA_CHANGE (0.13, ~5-day equivalent) when signal opposes current weight, ALPHA_REINFORCE (0.048, ~14-day equivalent) when signal reinforces current weight — detects habit change in EITHER direction (positive→negative AND negative→positive)
- CUSUM change-point detection with global scope
- CUSUM alpha-boost effect (internal only, no UI change)
- CUSUM state persistence in chrome.storage.local
- Page topics extracted from ExtractionPlan-filtered content (no nav/footer noise)
- Stopword filtering in heuristic candidate generation
- Local embedding clustering via already-loaded MiniLM model
- Fallback to empty array on embed failure
- All new code under TDD
- Performance: topic extraction < 500ms

### Must NOT Have (Guardrails)
- NO remote LLM calls for topic extraction (zero API cost)
- NO changes to `getPreferenceProfile()` return type (`Record<string, number>`)
- NO changes to content-item-tracker's LLM-based `extractTopics()` (Path B stays as-is)
- NO consolidation of stopword lists across features (out of scope)
- NO wiring FeedbackTracker into predictive-preload (different pipeline)
- NO changes to ExtractionPlan interpreter or plan-generator
- NO dedup threshold tuning (keep `DEDUP_THRESHOLD = 0.95`)
- NO queue/semaphore for embed worker
- NO per-topic CUSUM (global only for V1)
- NO UI-visible changes from CUSUM detection
- NO changes to the LLM prediction prompt text

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks in this plan MUST be verifiable WITHOUT any human action.
> Every criterion MUST be verifiable by running a command or using a tool.

### Test Decision
- **Infrastructure exists**: YES (Bun test, co-located *.test.ts)
- **Automated tests**: TDD (mandated by AGENTS.md)
- **Framework**: `bun test`

### TDD Workflow Per Task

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

### Agent-Executed QA Scenarios

| Type | Tool | How Agent Verifies |
|------|------|-------------------|
| **Unit tests** | Bash (`bun test`) | Run test file, assert all pass |
| **Regression** | Bash (`bun test`) | Run full related test suite |
| **Performance** | Bash (`bun test`) | Assert completion < 500ms in test |

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately — 3 tasks, all independent):
├── Task 1: CUSUM detector utility [no deps]
├── Task 2: EMA scoring in topic-preference-store [no deps]
└── Task 4: Page topic extractor module [no deps]

Wave 2 (After Wave 1 — 2 tasks):
├── Task 3: Wire CUSUM into batch processor [depends: 1, 2]
└── Task 5: Embedding-based topic clustering [depends: 4]

Wave 3 (After Wave 2 — 1 task):
└── Task 6: Regression & integration testing [depends: 3, 5]

Critical Path: Task 2 → Task 3 → Task 6
Parallel Speedup: ~40% faster than sequential
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 3 | 2, 4 |
| 2 | None | 3 | 1, 4 |
| 3 | 1, 2 | 6 | 5 |
| 4 | None | 5 | 1, 2 |
| 5 | 4 | 6 | 3 |
| 6 | 3, 5 | None | None (final) |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Agents |
|------|-------|-------------------|
| 1 | 1, 2, 4 | 3x `task(category="quick", ...)` in parallel |
| 2 | 3, 5 | 2x `task(category="unspecified-low", ...)` in parallel |
| 3 | 6 | 1x `task(category="unspecified-low", ...)` sequential |

---

## TODOs

- [ ] 1. CUSUM Change-Point Detector Utility

  **What to do**:
  - Create `src/infra/recommendation/cusum-detector.ts` with a `CUSUMDetector` class/factory
  - Implements the CUSUM algorithm: tracks `gPlus` and `gMinus` cumulative sums
  - Formula: `g⁺ = max(g⁺ + value - drift, 0)`, `g⁻ = max(g⁻ - value - drift, 0)`
  - Change detected when `g⁺ > threshold` OR `g⁻ > threshold`, then auto-resets
  - Interface:
    ```typescript
    interface CUSUMDetector {
      update(value: number): boolean; // returns true if change detected
      getState(): { gPlus: number; gMinus: number };
      loadState(state: { gPlus: number; gMinus: number }): void;
      reset(): void;
    }
    function createCUSUMDetector(opts: { threshold: number; drift: number }): CUSUMDetector;
    ```
  - `getState()` and `loadState()` enable persistence across service worker restarts
  - Write TDD tests first covering:
    - No detection on neutral input (all zeros)
    - No detection on alternating noise (+1, -1, +1, -1...)
    - Detection on sustained positive burst (10+ consecutive +1)
    - Detection on sustained negative burst (10+ consecutive -1)
    - Auto-reset after detection (next update starts fresh)
    - State serialization/deserialization round-trip
    - Configurable threshold sensitivity

  **Must NOT do**:
  - No per-topic CUSUM (this is a generic utility, one instance per use)
  - No persistence logic (handled by caller)
  - No chrome.storage access (pure logic)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Self-contained utility module, ~25 lines of logic + ~80 lines of tests. No dependencies on other modules.
  - **Skills**: []
    - No special skills needed — pure TypeScript math utility
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI involved
    - `playwright`: No browser interaction

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 2, 4)
  - **Blocks**: Task 3
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/feedback-tracker.ts:9-39` — Similar pure-logic class with record/query pattern. Follow this module structure (class with methods, no deps injection for pure logic).

  **API/Type References**:
  - None — standalone utility

  **Test References**:
  - `src/infra/recommendation/profiling.test.ts:231-284` — FeedbackTracker test structure. Follow describe/it pattern with beforeEach reset. Use deterministic values, not Date.now().

  **External References**:
  - CUSUM algorithm: `g⁺[t] = max(g⁺[t-1] + x[t] - k, 0)` where k=drift, alarm when g⁺ > h (threshold)
  - Reference: https://en.wikipedia.org/wiki/CUSUM — standard algorithm, parameters h (threshold) and k (drift)

  **Acceptance Criteria**:

  - [ ] Test file created: `src/infra/recommendation/cusum-detector.test.ts`
  - [ ] `bun test src/infra/recommendation/cusum-detector.test.ts` → PASS (7+ tests, 0 failures)
  - [ ] Module exports `createCUSUMDetector` and `CUSUMDetector` type

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: CUSUM tests pass
    Tool: Bash (bun test)
    Preconditions: Source files created
    Steps:
      1. Run: bun test src/infra/recommendation/cusum-detector.test.ts
      2. Assert: exit code 0
      3. Assert: stdout contains "pass" for all test cases
      4. Assert: stdout shows 0 failures
    Expected Result: All CUSUM tests pass
    Evidence: Terminal output captured

  Scenario: CUSUM does not false-trigger on noise
    Tool: Bash (bun test)
    Preconditions: Test includes alternating +1/-1 pattern for 20 iterations
    Steps:
      1. Run: bun test src/infra/recommendation/cusum-detector.test.ts --filter "noise"
      2. Assert: test asserts update() returns false for all 20 iterations
    Expected Result: No false detection on noise
    Evidence: Terminal output captured

  Scenario: CUSUM detects sustained shift
    Tool: Bash (bun test)
    Preconditions: Test includes 10 consecutive +1 signals after neutral baseline
    Steps:
      1. Run: bun test src/infra/recommendation/cusum-detector.test.ts --filter "burst"
      2. Assert: test asserts update() returns true within the burst
    Expected Result: Shift detected during sustained burst
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(recommendation): add CUSUM change-point detector utility`
  - Files: `src/infra/recommendation/cusum-detector.ts`, `src/infra/recommendation/cusum-detector.test.ts`
  - Pre-commit: `bun test src/infra/recommendation/cusum-detector.test.ts`

---

- [ ] 2. EMA Scoring with Asymmetric Decay in TopicPreferenceStore

  **What to do**:
  - Modify `src/infra/recommendation/topic-preference-store.ts`:
    - Add constants for direction-aware asymmetric EMA alpha values:
      ```typescript
      const ALPHA_CHANGE = 0.13;      // ~5-day half-life equivalent — used when signal OPPOSES current weight direction
      const ALPHA_REINFORCE = 0.048;  // ~14-day half-life equivalent — used when signal REINFORCES current weight direction
      ```
    - In `adjustWeight()`: Replace `existing.weight + delta` with direction-aware EMA:
      ```typescript
      const isOpposing = (delta > 0 && existing.weight < 0) || (delta < 0 && existing.weight > 0);
      const alpha = isOpposing ? ALPHA_CHANGE : ALPHA_REINFORCE;
      const newWeight = alpha * delta + (1 - alpha) * existing.weight;
      ```
      **Why direction-aware instead of signal-type-based**: If alpha were tied to signal type (positive=slow, negative=fast), then positive→negative shifts are detected quickly but negative→positive shifts are slow (~15 signals to cross zero vs ~5). Direction-aware alpha detects habit change equally fast in BOTH directions:
      - Liked topic, negative signal → opposing → ALPHA_CHANGE (fast detection)
      - Disliked topic, positive signal → opposing → ALPHA_CHANGE (fast detection)
      - Liked topic, positive signal → reinforcing → ALPHA_REINFORCE (stable)
      - Disliked topic, negative signal → reinforcing → ALPHA_REINFORCE (stable)
    - In `insert()` merge case: Replace `bestRecord.weight + weight` with direction-aware EMA:
      ```typescript
      const isOpposing = (weight > 0 && bestRecord.weight < 0) || (weight < 0 && bestRecord.weight > 0);
      const alpha = isOpposing ? ALPHA_CHANGE : ALPHA_REINFORCE;
      const mergedWeight = alpha * weight + (1 - alpha) * bestRecord.weight;
      ```
  - Update `src/infra/recommendation/topic-preference-store.test.ts`:
    - Update assertions that expect additive semantics
    - Add new tests for:
      - Weight converges toward signal (multiple positive → approaches 1.0)
      - Weight bounded (never exceeds ±1.0 range after many signals)
      - Direction-aware asymmetry: positive→negative shift detected fast (opposing → ALPHA_CHANGE)
      - Direction-aware asymmetry: negative→positive shift detected fast (opposing → ALPHA_CHANGE)
      - Reinforcement is smooth (same-direction signals use ALPHA_REINFORCE)
      - Existing records without new fields handled with defaults (backward compat)
  - Write TDD tests first for the new behavior, then modify implementation

  **Must NOT do**:
  - No changes to `adjustWeight()` function signature (direction inferred from delta sign vs existing weight)
  - No changes to `getPreferenceProfile()` return type
  - No changes to `score()` logic (it works with whatever weights are stored)
  - No timestamp parameters added
  - No changes to DEDUP_THRESHOLD
  - No signal-type-based alpha selection (do NOT use `delta >= 0 ? SLOW : FAST` — use direction-aware opposing/reinforcing logic instead)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Modifying existing module with clear formula change. Most work is updating test assertions.
  - **Skills**: []
    - No special skills needed — math formula change in existing module
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI involved

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 4)
  - **Blocks**: Task 3
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/topic-preference-store.ts:64-77` — Current `adjustWeight()` implementation. Change the weight update formula on line 70.
  - `src/infra/recommendation/topic-preference-store.ts:47-51` — Current `insert()` merge case. Change weight merge on line 50.
  - `src/infra/recommendation/user-embedding.ts:39-53` — Existing EMA implementation in the codebase. Follow same `oldVal * (1 - alpha) + newVal * alpha` pattern.
  - `src/infra/recommendation/feedback-tracker.ts:20-23` — Existing decay formula pattern for reference.

  **API/Type References**:
  - `src/infra/memory/stores.ts:68-74` — `TopicPreferenceRecord` schema. No changes needed — `weight` field already stores number.
  - `src/infra/recommendation/topic-preference-store.ts:10-16` — `TopicPreferenceStore` interface. No changes.

  **Test References**:
  - `src/infra/recommendation/topic-preference-store.test.ts` — Full test file. MUST audit every test and update assertions that assume additive weight math. Key tests to update:
    - Any test asserting `weight = initial + delta` must change to `weight = alpha * delta + (1-alpha) * initial`
    - Tests for `insert()` merge behavior
    - Tests for `adjustWeight()` on existing topics
  - `src/infra/recommendation/profiling.test.ts:129-157` — EMA tests for UserEmbeddingBuilder. Follow same assertion pattern (`toBeCloseTo` with precision).

  **Acceptance Criteria**:

  - [ ] `bun test src/infra/recommendation/topic-preference-store.test.ts` → PASS (all tests, 0 failures)
  - [ ] Test covers: weight converges toward 1.0 after 50 positive signals (assert `> 0.9, < 1.1`)
  - [ ] Test covers: weight converges toward -1.0 after 50 negative signals
  - [ ] Test covers: positive→negative shift uses ALPHA_CHANGE (fast) — weight at -0.8 after 10 positive then 8 negative
  - [ ] Test covers: negative→positive shift uses ALPHA_CHANGE (fast) — weight crosses zero within ~5 opposing signals from -0.8
  - [ ] Test covers: reinforcement uses ALPHA_REINFORCE (smooth) — 10 consecutive positive signals converge slowly
  - [ ] Test covers: existing records (no new fields) handled without errors
  - [ ] No changes to adjustWeight() signature or getPreferenceProfile() return type

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: All topic-preference-store tests pass after EMA change
    Tool: Bash (bun test)
    Preconditions: EMA changes applied to topic-preference-store.ts
    Steps:
      1. Run: bun test src/infra/recommendation/topic-preference-store.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All tests pass including new EMA-specific tests
    Evidence: Terminal output captured

  Scenario: Weight convergence is bounded
    Tool: Bash (bun test)
    Preconditions: Test applies 100 consecutive positive signals to same topic
    Steps:
      1. Run: bun test src/infra/recommendation/topic-preference-store.test.ts --filter "converge"
      2. Assert: final weight is between 0.95 and 1.05
      3. Assert: weight at step 50 is close to weight at step 100 (convergence)
    Expected Result: Weight bounded, not growing to 100.0
    Evidence: Terminal output captured

  Scenario: Direction-aware alpha detects positive-to-negative shift fast
    Tool: Bash (bun test)
    Preconditions: Test applies 10 positive signals (weight → ~0.4), then 8 negative signals
    Steps:
      1. Run: bun test src/infra/recommendation/topic-preference-store.test.ts --filter "positive.*negative"
      2. Assert: negative signals use ALPHA_CHANGE (0.13) because they oppose positive weight
      3. Assert: weight crosses zero within 8 opposing signals
    Expected Result: Fast detection of positive→negative habit change
    Evidence: Terminal output captured

  Scenario: Direction-aware alpha detects negative-to-positive shift fast
    Tool: Bash (bun test)
    Preconditions: Test applies 10 negative signals (weight → ~-0.4), then 5 positive signals
    Steps:
      1. Run: bun test src/infra/recommendation/topic-preference-store.test.ts --filter "negative.*positive"
      2. Assert: positive signals use ALPHA_CHANGE (0.13) because they oppose negative weight
      3. Assert: weight crosses zero within ~5 opposing signals
    Expected Result: Fast detection of negative→positive habit change (symmetric with above)
    Evidence: Terminal output captured

  Scenario: Reinforcement is smooth and stable
    Tool: Bash (bun test)
    Preconditions: Test applies 20 consecutive positive signals to positive weight
    Steps:
      1. Run: bun test src/infra/recommendation/topic-preference-store.test.ts --filter "reinforc"
      2. Assert: signals use ALPHA_REINFORCE (0.048, smooth)
      3. Assert: weight change per step is small (gradual convergence toward 1.0)
    Expected Result: Same-direction signals don't cause volatile weight jumps
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(recommendation): replace additive scoring with EMA asymmetric decay`
  - Files: `src/infra/recommendation/topic-preference-store.ts`, `src/infra/recommendation/topic-preference-store.test.ts`
  - Pre-commit: `bun test src/infra/recommendation/topic-preference-store.test.ts`

---

- [ ] 3. Wire CUSUM into Batch Processor with Persistent State

  **What to do**:
  - Modify `src/infra/recommendation/preference-batch-processor.ts`:
    - Add CUSUM detector as a dependency:
      ```typescript
      export interface PreferenceBatchDeps {
        adjustWeight: (topic: string, delta: number) => Promise<void>;
        getBufferedEvents: () => Promise<EngagementEvent[]>;
        clearBuffer: () => Promise<void>;
        persistBuffer: (events: EngagementEvent[]) => Promise<void>;
        // NEW:
        getCusumState: () => Promise<{ gPlus: number; gMinus: number } | undefined>;
        persistCusumState: (state: { gPlus: number; gMinus: number }) => Promise<void>;
      }
      ```
    - In `process()`:
      1. Load CUSUM state from persistence (or create fresh)
      2. After processing each event, feed the average signal direction to CUSUM
      3. If CUSUM detects change: temporarily use boosted alpha (2x normal) for remaining events in this batch
      4. Persist CUSUM state after batch completes
    - The CUSUM input should be the net signal direction of the batch: `positiveCount - negativeCount` normalized
  - Modify `src/entrypoints/background/handlers.ts`:
    - Wire CUSUM persistence deps using `chrome.storage.local` (key: `cusum_detector_state`)
    - Follow existing pattern for `ENGAGEMENT_BUFFER_KEY`
  - Update `src/infra/recommendation/preference-batch-processor.test.ts`:
    - Add mock deps for CUSUM state persistence
    - Test: CUSUM does not boost alpha on normal mixed signals
    - Test: CUSUM boosts alpha when sustained positive burst detected
    - Test: CUSUM state persisted after batch processing
    - Test: CUSUM state loaded on startup
    - Test: graceful handling when CUSUM state is undefined (cold start)

  **Must NOT do**:
  - No per-topic CUSUM — one global instance
  - No UI-visible effects from CUSUM detection
  - No changes to EngagementEvent interface
  - No changes to the process() error recovery pattern (keep persist-remaining-on-failure)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Modifying existing batch processor with dependency on new CUSUM module. Requires understanding both modules and the handler wiring.
  - **Skills**: []
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI
    - `playwright`: No browser testing

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Task 5)
  - **Parallel Group**: Wave 2
  - **Blocks**: Task 6
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/preference-batch-processor.ts:42-70` — Current `process()` implementation. Add CUSUM logic around the event loop. Preserve error recovery pattern (lines 64-68).
  - `src/infra/recommendation/preference-batch-processor.ts:36-40` — Current `buffer()` implementation with persistence. Follow same pattern for CUSUM state.
  - `src/entrypoints/background/handlers.ts:365-377` — Current batch processor dep wiring with `chrome.storage.local`. Add `getCusumState`/`persistCusumState` following same pattern.

  **API/Type References**:
  - `src/infra/recommendation/cusum-detector.ts` — (Task 1 output) `createCUSUMDetector`, `CUSUMDetector` type, `getState()`, `loadState()`
  - `src/infra/recommendation/preference-batch-processor.ts:1-6` — `EngagementEvent` interface (unchanged)
  - `src/infra/recommendation/preference-batch-processor.ts:8-13` — `PreferenceBatchDeps` interface (extend with CUSUM deps)

  **Test References**:
  - `src/infra/recommendation/preference-batch-processor.test.ts` — Full test file. Add new describe block for CUSUM integration. Follow existing mock pattern.

  **Documentation References**:
  - `src/entrypoints/background/handlers.ts:93` — Import location for batch processor

  **Acceptance Criteria**:

  - [ ] `bun test src/infra/recommendation/preference-batch-processor.test.ts` → PASS (all tests, 0 failures)
  - [ ] Test covers: normal mixed signals do NOT trigger CUSUM
  - [ ] Test covers: sustained burst triggers CUSUM and boosts alpha
  - [ ] Test covers: CUSUM state round-trips through persistence
  - [ ] Test covers: undefined CUSUM state on cold start handled gracefully
  - [ ] No changes to EngagementEvent interface

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Batch processor tests all pass with CUSUM wiring
    Tool: Bash (bun test)
    Preconditions: CUSUM wired into batch processor
    Steps:
      1. Run: bun test src/infra/recommendation/preference-batch-processor.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All existing + new CUSUM tests pass
    Evidence: Terminal output captured

  Scenario: CUSUM state persists across batch invocations
    Tool: Bash (bun test)
    Preconditions: Test simulates two batch.process() calls with persistence between them
    Steps:
      1. Run: bun test src/infra/recommendation/preference-batch-processor.test.ts --filter "persist"
      2. Assert: persistCusumState called with non-zero values after first batch
      3. Assert: getCusumState called at start of second batch
    Expected Result: CUSUM state survives between batch invocations
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(recommendation): wire CUSUM change detection into batch processor`
  - Files: `src/infra/recommendation/preference-batch-processor.ts`, `src/infra/recommendation/preference-batch-processor.test.ts`, `src/entrypoints/background/handlers.ts`
  - Pre-commit: `bun test src/infra/recommendation/preference-batch-processor.test.ts`

---

- [ ] 4. Page Topic Extractor Module with Content Filtering

  **What to do**:
  - Create `src/features/predictive-preload/page-topic-extractor.ts`:
    - Extract and improve the `extractPageTopics()` logic from `index.ts:41-58`
    - Add dependency injection for testability:
      ```typescript
      export interface PageTopicExtractorDeps {
        getTextContent: () => string;  // replaces document.body.textContent
        getContentSelector: () => string | null;  // from ExtractionPlan
        getStripSelectors: () => string[];  // from ExtractionPlan
      }

      export interface PageTopicExtractor {
        extractCandidates(): string[];  // returns heuristic candidate terms
      }
      ```
    - Use ExtractionPlan's `contentSelector` to scope to main content (not body)
    - Use `stripSelectors` to remove nav, footer, sidebar, ad elements
    - Implement improved tokenization:
      - Shared STOPWORDS set (superset of existing lists in content-filter and intent-labeling)
      - Minimum token length: 4 characters
      - Support bigrams for multi-word topics (e.g., "machine learning")
      - Cross-paragraph consensus: tokens appearing in 2+ paragraphs get weight boost
    - Truncate input to 5000 characters max to bound performance
    - Cap output candidates at 20 for downstream embedding step
  - Create `src/features/predictive-preload/page-topic-extractor.test.ts`:
    - Test with mock DOM content (no real DOM needed — inject via getTextContent)
    - Test: stopwords filtered out
    - Test: nav/footer text excluded when contentSelector provided
    - Test: bigrams extracted ("machine learning" not just "machine" + "learning")
    - Test: cross-paragraph consensus boosts repeated terms
    - Test: empty/short input returns empty array
    - Test: output capped at 20 candidates
    - Test: large input (>5000 chars) is truncated

  **Must NOT do**:
  - No embedding calls in this module (that's Task 5)
  - No remote LLM calls
  - No DOM access directly — use injected deps for testability
  - No modifying `index.ts` yet (that's Task 5)
  - No importing from content-filter or intent-labeling (copy stopwords, don't create shared module)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: New standalone module with clear specs. Pure string processing, no complex dependencies.
  - **Skills**: []
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 2)
  - **Blocks**: Task 5
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/index.ts:41-58` — Current `extractPageTopics()` implementation being replaced. EXTRACT this logic, don't delete it yet.
  - `src/features/content-filter/index.ts:47-50,87-93` — STOPWORDS set + tokenize function. Copy the stopword list, expand it. Do NOT import from content-filter.
  - `src/features/intent-labeling/index.ts:14-18,62-68` — Same STOPWORDS + tokenize pattern. Reference for the expected stopword list.

  **API/Type References**:
  - `src/infra/messaging/contracts.ts:61-69` — `ExtractionPlan` interface. `contentSelector` and `stripSelectors` fields are the inputs for content filtering.

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts` — Existing test patterns for the feature. Follow mock setup style.

  **Acceptance Criteria**:

  - [ ] Test file created: `src/features/predictive-preload/page-topic-extractor.test.ts`
  - [ ] `bun test src/features/predictive-preload/page-topic-extractor.test.ts` → PASS (8+ tests, 0 failures)
  - [ ] Module exports `createPageTopicExtractor` and types
  - [ ] Stopwords include at least: the, this, that, with, from, have, about, your, into, there, their, were, which, would, could, should
  - [ ] Input truncated at 5000 chars
  - [ ] Output capped at 20 candidates

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Page topic extractor tests pass
    Tool: Bash (bun test)
    Preconditions: Module and tests created
    Steps:
      1. Run: bun test src/features/predictive-preload/page-topic-extractor.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All topic extraction tests pass
    Evidence: Terminal output captured

  Scenario: Stopwords are filtered
    Tool: Bash (bun test)
    Preconditions: Test provides text "the quick brown fox which would have about your"
    Steps:
      1. Run: bun test src/features/predictive-preload/page-topic-extractor.test.ts --filter "stopword"
      2. Assert: candidates do not contain "the", "which", "would", "have", "about", "your"
      3. Assert: candidates contain "quick", "brown"
    Expected Result: Stopwords removed from candidates
    Evidence: Terminal output captured

  Scenario: Content selector filters noise
    Tool: Bash (bun test)
    Preconditions: Test provides text with nav="Home About Contact" and main="Machine learning transforms diagnostics"
    Steps:
      1. Run: bun test src/features/predictive-preload/page-topic-extractor.test.ts --filter "content"
      2. Assert: candidates contain "machine", "learning" or "machine learning"
      3. Assert: candidates do not contain "home", "contact"
    Expected Result: Nav text excluded from candidates
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(predictive-preload): add page topic extractor with content filtering`
  - Files: `src/features/predictive-preload/page-topic-extractor.ts`, `src/features/predictive-preload/page-topic-extractor.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/page-topic-extractor.test.ts`

---

- [ ] 5. Embedding-Based Topic Clustering & Integration

  **What to do**:
  - Extend `src/features/predictive-preload/page-topic-extractor.ts`:
    - Add embedding-based clustering to the module:
      ```typescript
      export interface EmbeddingPageTopicExtractorDeps extends PageTopicExtractorDeps {
        embed: (texts: string[]) => Promise<number[][]>;  // local MiniLM embedder
      }

      export interface EmbeddingPageTopicExtractor extends PageTopicExtractor {
        extractTopics(): Promise<string[]>;  // candidates → embed → cluster → top 5
      }
      ```
    - Implement greedy clustering:
      1. Get candidates from `extractCandidates()` (max 20)
      2. Embed all candidates via `deps.embed(candidates)` (batch call)
      3. Greedy cluster: for each candidate, merge into existing cluster if cosine similarity > 0.7
      4. From each cluster, pick the term with highest TF-IDF score as representative
      5. Return top 5 cluster representatives sorted by cluster size (largest first)
    - Add fallback: if `embed()` throws, return empty `[]`
    - Add performance guard: if candidates < 3, skip embedding and return candidates directly
  - Extend `src/features/predictive-preload/page-topic-extractor.test.ts`:
    - Add tests using mock embedder that returns controlled 384-dim vectors
    - Test: semantically similar candidates cluster together (mock similar vectors)
    - Test: dissimilar candidates stay separate (mock distant vectors)
    - Test: embed failure returns empty array fallback
    - Test: < 3 candidates skip embedding entirely
    - Test: output capped at 5 topics
    - Test: performance — extraction completes in < 500ms (use simple mock embedder)
  - Modify `src/features/predictive-preload/index.ts`:
    - Replace inline `extractPageTopics()` (lines 41-58) with new module
    - Wire deps: `embed` → use `sendMessage('embed', ...)` or access local embedder
    - Wire `getContentSelector` → `activePlan?.contentSelector ?? null`
    - Wire `getStripSelectors` → `activePlan?.stripSelectors ?? []`
    - Wire `getTextContent` → `document.body?.textContent ?? ''`
    - Update `initialize()` to use `await extractor.extractTopics()` instead of `extractPageTopics()`
    - Keep the old `extractPageTopics()` function temporarily for the `onNavigate` handler (lines 200-206) which calls `extractPageTopics().slice(0, 5)` — OR update that too to use cached topics
  - Update `src/features/predictive-preload/predictive-preload.test.ts` if any tests rely on the old extractPageTopics behavior

  **Must NOT do**:
  - No remote LLM calls — embedding only via local model
  - No changes to contentTracker's LLM-based extractTopics (Path B)
  - No queue/semaphore for embed worker
  - No dedup threshold changes in topic-preference-store

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Extends Task 4's module with embedding logic, and integrates into the main index.ts. Touches multiple files, needs understanding of embedder pipeline.
  - **Skills**: []
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI changes
    - `playwright`: No browser testing needed

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Task 3)
  - **Parallel Group**: Wave 2
  - **Blocks**: Task 6
  - **Blocked By**: Task 4

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/page-topic-extractor.ts` — (Task 4 output) The module to extend with embedding clustering
  - `src/features/predictive-preload/index.ts:41-58` — The function being replaced. Remove this after wiring new module.
  - `src/features/predictive-preload/index.ts:156-161` — Where `PredictionContext` is built with `pageTopics: extractPageTopics()`. This call changes to use the new module.
  - `src/features/predictive-preload/index.ts:200-206` — `onNavigate` handler also calls `extractPageTopics()` for engagement event topics. Update to use cached topics from new module.
  - `src/infra/recommendation/topic-preference-store.ts:22-26` — `denseCosineSimilarity()` function. Reuse for clustering cosine comparison.

  **API/Type References**:
  - `src/infra/embedding/local-embedder.ts:10-14` — `LocalEmbedder` interface: `embed(texts: string[]) → Promise<number[][]>`. This is the existing local model API.
  - `src/infra/embedding/local-embedder.ts:16-20` — `l2Normalize()` utility. Vectors are already normalized by the embedder.

  **Test References**:
  - `src/infra/recommendation/topic-preference-store.test.ts:30-35` — Mock vector setup pattern using `makeVector()` helper. Follow this for creating controlled 384-dim test vectors.
  - `src/features/predictive-preload/predictive-preload.test.ts` — Integration test patterns. Check if any test mocks `extractPageTopics` behavior.
  - `src/infra/embedding/local-embedder.test.ts:18-28` — Mock pipeline pattern for testing embedding calls.

  **Acceptance Criteria**:

  - [ ] `bun test src/features/predictive-preload/page-topic-extractor.test.ts` → PASS (all tests, 0 failures)
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → PASS (no regression)
  - [ ] Test covers: similar candidates cluster (mock vectors with cosine sim > 0.7)
  - [ ] Test covers: embed failure returns `[]`
  - [ ] Test covers: < 3 candidates skip embedding
  - [ ] Test covers: output is at most 5 topics
  - [ ] Test covers: performance < 500ms assertion
  - [ ] Old inline `extractPageTopics()` function removed from index.ts
  - [ ] Zero remote LLM calls in the topic extraction path

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Embedding-based topic extraction tests pass
    Tool: Bash (bun test)
    Preconditions: Embedding clustering implemented and wired
    Steps:
      1. Run: bun test src/features/predictive-preload/page-topic-extractor.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All extraction tests pass including embedding scenarios
    Evidence: Terminal output captured

  Scenario: No regression in predictive-preload integration tests
    Tool: Bash (bun test)
    Preconditions: index.ts wired to new module
    Steps:
      1. Run: bun test src/features/predictive-preload/predictive-preload.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: Existing integration tests still pass
    Evidence: Terminal output captured

  Scenario: Embed failure gracefully falls back
    Tool: Bash (bun test)
    Preconditions: Test provides mock embedder that throws Error
    Steps:
      1. Run: bun test src/features/predictive-preload/page-topic-extractor.test.ts --filter "fallback"
      2. Assert: extractTopics() returns empty array
      3. Assert: no unhandled exceptions
    Expected Result: Graceful fallback on embed failure
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(predictive-preload): add embedding-based topic clustering, replace word-frequency extraction`
  - Files: `src/features/predictive-preload/page-topic-extractor.ts`, `src/features/predictive-preload/page-topic-extractor.test.ts`, `src/features/predictive-preload/index.ts`
  - Pre-commit: `bun test src/features/predictive-preload/`

---

- [ ] 6. Regression Testing & Integration Verification

  **What to do**:
  - Run the FULL test suite for all modified and adjacent modules:
    1. `bun test src/infra/recommendation/` — all recommendation infra tests
    2. `bun test src/features/predictive-preload/` — all predictive-preload tests
    3. `bun test src/entrypoints/background/handlers.test.ts` — handler wiring tests
  - Fix any regressions found:
    - `handlers.test.ts` mocks for `bufferEngagementEvent` may need CUSUM state deps
    - Test fixtures with specific weight values may need recalculation
    - Any test that imports from modified modules may need assertion updates
  - Verify backward compatibility:
    - Existing IndexedDB records (no new fields) still work
    - `getPreferenceProfile()` still returns `Record<string, number>`
    - Empty topic preferences store doesn't crash
  - Run `bun test` project-wide to catch any unexpected breakage

  **Must NOT do**:
  - No functional changes — only test fixes and assertions
  - No new features or behavior changes
  - No "while we're here" improvements to adjacent code

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Test maintenance and regression hunting. Needs to understand the full change scope but isn't writing new logic.
  - **Skills**: []
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3 (final, sequential)
  - **Blocks**: None (final task)
  - **Blocked By**: Tasks 3, 5

  **References**:

  **Pattern References**:
  - All test files modified in Tasks 1-5

  **Test References**:
  - `src/infra/recommendation/topic-preference-store.test.ts` — May need assertion updates for EMA semantics
  - `src/infra/recommendation/preference-batch-processor.test.ts` — May need mock updates for CUSUM deps
  - `src/entrypoints/background/handlers.test.ts:103-105` — Mock deps include `getTopicPreferences` and `bufferEngagementEvent`. May need CUSUM state mocks added.
  - `src/features/predictive-preload/predictive-preload.test.ts` — Integration tests. Check all `getTopicPreferences` return values and `extractPageTopics` behavior assumptions.

  **Acceptance Criteria**:

  - [ ] `bun test src/infra/recommendation/` → PASS (0 failures)
  - [ ] `bun test src/features/predictive-preload/` → PASS (0 failures)
  - [ ] `bun test src/entrypoints/background/handlers.test.ts` → PASS (0 failures)
  - [ ] `bun test` (project-wide) → no new failures introduced
  - [ ] Zero test files skipped or commented out

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Full recommendation infra test suite passes
    Tool: Bash (bun test)
    Preconditions: All Tasks 1-5 changes committed
    Steps:
      1. Run: bun test src/infra/recommendation/
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All recommendation tests pass
    Evidence: Terminal output captured

  Scenario: Full predictive-preload test suite passes
    Tool: Bash (bun test)
    Preconditions: All Tasks 1-5 changes committed
    Steps:
      1. Run: bun test src/features/predictive-preload/
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All predictive-preload tests pass
    Evidence: Terminal output captured

  Scenario: Handler wiring tests pass
    Tool: Bash (bun test)
    Preconditions: handlers.ts updated with CUSUM deps
    Steps:
      1. Run: bun test src/entrypoints/background/handlers.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: Handler tests pass with new CUSUM deps
    Evidence: Terminal output captured

  Scenario: No project-wide regression
    Tool: Bash (bun test)
    Preconditions: All changes committed
    Steps:
      1. Run: bun test
      2. Assert: exit code 0
      3. Assert: failure count equals pre-change failure count (zero new failures)
    Expected Result: No regression across entire project
    Evidence: Terminal output captured
  ```

  **Commit**: YES (if any test fixes were needed)
  - Message: `test: update test assertions for EMA scoring and topic extraction changes`
  - Files: any test files with updated assertions
  - Pre-commit: `bun test`

---

## Commit Strategy

| After Task | Message | Key Files | Verification |
|------------|---------|-----------|--------------|
| 1 | `feat(recommendation): add CUSUM change-point detector utility` | cusum-detector.ts, cusum-detector.test.ts | `bun test src/infra/recommendation/cusum-detector.test.ts` |
| 2 | `feat(recommendation): replace additive scoring with direction-aware EMA decay` | topic-preference-store.ts, topic-preference-store.test.ts | `bun test src/infra/recommendation/topic-preference-store.test.ts` |
| 3 | `feat(recommendation): wire CUSUM change detection into batch processor` | preference-batch-processor.ts, preference-batch-processor.test.ts, handlers.ts | `bun test src/infra/recommendation/preference-batch-processor.test.ts` |
| 4 | `feat(predictive-preload): add page topic extractor with content filtering` | page-topic-extractor.ts, page-topic-extractor.test.ts | `bun test src/features/predictive-preload/page-topic-extractor.test.ts` |
| 5 | `feat(predictive-preload): add embedding-based topic clustering, replace word-frequency extraction` | page-topic-extractor.ts, page-topic-extractor.test.ts, index.ts | `bun test src/features/predictive-preload/` |
| 6 | `test: update test assertions for EMA scoring and topic extraction changes` | *.test.ts | `bun test` |

---

## Success Criteria

### Verification Commands
```bash
# All recommendation infra tests
bun test src/infra/recommendation/  # Expected: 0 failures

# All predictive-preload tests
bun test src/features/predictive-preload/  # Expected: 0 failures

# Handler wiring
bun test src/entrypoints/background/handlers.test.ts  # Expected: 0 failures

# Full project (no regression)
bun test  # Expected: 0 new failures
```

### Final Checklist
- [ ] EMA scoring converges (50 positive signals → weight ~0.99, not 50.0)
- [ ] Direction-aware alpha: opposing signals (habit change in EITHER direction) use ALPHA_CHANGE (fast)
- [ ] Direction-aware alpha: reinforcing signals (same direction) use ALPHA_REINFORCE (smooth)
- [ ] Positive→negative shift crosses zero within ~8 opposing signals
- [ ] Negative→positive shift crosses zero within ~5 opposing signals (symmetric fast detection)
- [ ] CUSUM detects sustained shift (10+ consecutive same-direction signals)
- [ ] CUSUM does NOT false-trigger on noise (alternating +1/-1)
- [ ] CUSUM state persists across service worker restarts
- [ ] Page topics use contentSelector to filter main content
- [ ] Page topics exclude stopwords
- [ ] Embedding clustering deduplicates semantically similar candidates
- [ ] Embed failure falls back to empty array (no crash)
- [ ] Topic extraction < 500ms
- [ ] Zero remote LLM calls for topic extraction
- [ ] No changes to getPreferenceProfile() return type
- [ ] No UI-visible changes
- [ ] All tests pass project-wide
