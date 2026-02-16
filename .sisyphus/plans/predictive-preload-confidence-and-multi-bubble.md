# Predictive Pre-load: Confidence Range Fix & Multi-Prediction Bubble

## TL;DR

> **Quick Summary**: Fix the confidence clamping from [0, 1] to [-1, 1] so the topic preference store's negative weight system actually works in predictions, and upgrade the "Up Next" bubble from showing 1 prediction to a stacked list of 2-3 with per-item navigate/dismiss controls.
>
> **Deliverables**:
> - Predictor confidence clamped to [-1, 1] with updated LLM prompt
> - Pre-summarizer MIN_CONFIDENCE lowered from 0.6 to 0.3
> - Up Next bubble renders stacked list of multiple predictions with per-item buttons
> - Predictions matched to summaries by URL (fixes latent index-pairing bug)
> - Per-item dismiss sends bounce signal only for that specific prediction
> - All existing tests updated + new tests for negative confidence and multi-prediction
>
> **Estimated Effort**: Medium
> **Parallel Execution**: YES - 2 waves
> **Critical Path**: Task 1 → Task 2 → Task 3 → Task 4

---

## Context

### Original Request
User identified two issues with the predictive pre-load feature:
1. The topic preference store (`topic-preference-store.ts`) operates on [-1, 1] weights with a fast opposing-sign shift mechanism (`ALPHA_CHANGE=0.13` vs `ALPHA_REINFORCE=0.048`), but `predictor.ts` clamps confidence to [0, 1] via `Math.max(0, Math.min(1, ...))`, making the entire negative weight system useless for predictions.
2. The pipeline generates up to 3 predictions and pre-summarizes up to 3, but only the top-1 is displayed in the bubble UI.

### Interview Summary
**Key Discussions**:
- Confirmed [0, 1] clamp exists at `predictor.ts:40` — `Math.max(0, Math.min(1, prediction.confidence))`
- Confirmed `up-next-bubble.ts` holds single `Prediction | null`, and `index.ts:164-170` only uses `predictions[0]` + `summaries[0]`
- User chose stacked list (all predictions visible at once) over swipeable
- User chose to keep positive threshold for filtering (MIN_CONFIDENCE stays positive)
- User chose per-item dismiss buttons (bounce signal only for the dismissed prediction)
- User chose MIN_CONFIDENCE = 0.3

**Research Findings**:
- `topic-preference-store.ts` tests confirm weights converge to -1.0 and +1.0 with proper opposing-sign fast-shift
- No [-1, 1] confidence logic exists anywhere in the predictor pipeline — grep confirmed
- Existing test file (`predictive-preload.test.ts`) has 699 lines with thorough coverage including wiring tests

### Metis Review
**Identified Gaps** (addressed):
- **Prediction-summary index misalignment (CRITICAL)**: Pre-summarizer can skip entries on fetch failure, causing `predictions[1]` to not correspond to `summaries[1]`. Fix: match by URL, not index.
- **Navigate semantics for multi-prediction**: `navigate()` needs URL parameter to identify which prediction was clicked. Wire engagement signal to specific URL.
- **LLM prompt needs explicit [-1, 1] range**: Without prompt update, LLMs default to [0, 1] interpretation of "confidence."
- **Wiring test fragility**: Tests check exact `sendMessageStub` call indices which will shift with multi-prediction. Restructure to check semantics not indices.
- **Dismiss signal ambiguity**: Resolved by user choosing per-item dismiss.

---

## Work Objectives

### Core Objective
Make the prediction confidence range match the preference store's [-1, 1] weight system, and display multiple predictions with per-item controls.

### Concrete Deliverables
- Updated `predictor.ts` with [-1, 1] clamping
- Updated LLM system prompt with explicit range semantics
- Updated `pre-summarizer.ts` with MIN_CONFIDENCE = 0.3
- Updated `up-next-bubble.ts` with multi-prediction BubbleState and per-item navigate/dismiss
- Updated `index.ts` with stacked DOM rendering and URL-based prediction-summary matching
- Updated `predictive-preload.test.ts` with full coverage for both changes

### Definition of Done
- [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → ALL PASS
- [ ] Negative confidence values preserved through predictor (not clamped to 0)
- [ ] Bubble renders 1-3 predictions as stacked list with per-item controls
- [ ] Predictions matched to summaries by URL, not array index
- [ ] No changes to files outside `src/features/predictive-preload/`

### Must Have
- [-1, 1] confidence clamping in predictor
- LLM prompt explicitly describes [-1, 1] range and semantics
- MIN_CONFIDENCE = 0.3 in pre-summarizer
- Stacked list rendering with per-item "Open" and "×" buttons
- URL-based prediction-summary matching
- Per-item dismiss sends bounce signal only for that prediction
- Per-item navigate sends positive engagement signal for that prediction
- Graceful rendering for 0, 1, 2, or 3 predictions
- TDD: all tests written before implementation

### Must NOT Have (Guardrails)
- NO changes to `topic-preference-store.ts` — it's working correctly
- NO changes to `page-topic-extractor.ts` — not in scope
- NO changes to files outside `src/features/predictive-preload/`
- NO new files — all changes fit in existing files
- NO animation, transitions, scroll behavior, or confidence badges in the UI
- NO refactoring pre-summarizer internals (keep sequential fetch pattern)
- NO refactoring bubble controller from factory function to class
- NO Shadow DOM or Web Components — keep existing `document.createElement` pattern
- NO changing `MAX_PREDICTIONS = 3` or `MAX_SUMMARIES = 3`
- NO changing the sort order logic — `sort((a, b) => b.confidence - a.confidence)` already handles [-1, 1]
- NO adding hover states, tooltips, or extra visual embellishments

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks are verified by `bun test` and agent-executed QA scenarios. No manual testing.

### Test Decision
- **Infrastructure exists**: YES
- **Automated tests**: TDD (RED-GREEN-REFACTOR)
- **Framework**: Bun test
- **Test file**: `src/features/predictive-preload/predictive-preload.test.ts` (co-located per AGENTS.md)

### Agent-Executed QA Scenarios (MANDATORY — ALL tasks)

Verification is via `bun test` for unit/integration tests. The predictive-preload feature is a content script with LLM dependencies mocked via `sendMessageStub`, so all verification runs through test commands — no browser needed for these changes.

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately):
├── Task 1: Confidence range [-1, 1] (predictor.ts + pre-summarizer.ts)
└── (independent, no dependencies)

Wave 2 (After Wave 1):
├── Task 2: Multi-prediction bubble state (up-next-bubble.ts)
└── (depends on Task 1 for confidence understanding, but technically independent)

Wave 3 (After Wave 2):
├── Task 3: Stacked list DOM + URL matching (index.ts)
└── (depends on Task 2 for new BubbleState interface)

Wave 4 (After Wave 3):
└── Task 4: Wiring test restructure + integration verification
    (depends on all prior tasks)
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 3, 4 | None |
| 2 | None | 3, 4 | 1 |
| 3 | 1, 2 | 4 | None |
| 4 | 1, 2, 3 | None | None (final) |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Agents |
|------|-------|-------------------|
| 1 | 1, 2 | `task(category="quick", load_skills=[], run_in_background=false)` — each is a small, focused change |
| 2 | 3 | `task(category="unspecified-high", load_skills=["frontend-ui-ux"], run_in_background=false)` — DOM rendering + wiring |
| 3 | 4 | `task(category="unspecified-high", load_skills=[], run_in_background=false)` — test restructure |

---

## TODOs

- [ ] 1. Confidence Range [-1, 1] Fix

  **What to do**:

  **RED** (write failing tests first):
  - In `predictive-preload.test.ts`, add to `describe('Predictor')`:
    - Test: prediction with confidence -0.5 → output confidence is -0.5 (not clamped to 0)
    - Test: prediction with confidence -2.0 → output confidence is -1.0 (clamped at lower bound)
    - Test: prediction with confidence 1.5 → output confidence is 1.0 (existing upper bound unchanged)
    - Test: mixed positive and negative confidences sort correctly: [-0.3, 0.9, 0.4] → [0.9, 0.4, -0.3]
  - Update `pre-summarizer.ts` test `'only summarizes predictions with confidence > 0.6'` → change to 0.3
  - Add test: predictions with confidence 0.2 (below new 0.3 threshold) are filtered out
  - Add test: predictions with negative confidence are filtered out by MIN_CONFIDENCE
  - Run: `bun test src/features/predictive-preload/predictive-preload.test.ts` → expect FAIL

  **GREEN** (implement minimum to pass):
  - `predictor.ts:40`: Change `Math.max(0, Math.min(1, prediction.confidence))` → `Math.max(-1, Math.min(1, prediction.confidence))`
  - `pre-summarizer.ts:17`: Change `const MIN_CONFIDENCE = 0.6` → `const MIN_CONFIDENCE = 0.3`
  - `index.ts:219-221`: Update LLM system prompt to:
    ```
    You are a browsing prediction engine. Given the current page context and user topic preferences, predict 1-3 pages the user is likely to visit next. Prefer topics the user has shown interest in. Return JSON: [{url, title, confidence}] where confidence is a relevance score from -1 (user dislikes this topic) to 1 (highly relevant).
    ```
  - Run: `bun test src/features/predictive-preload/predictive-preload.test.ts` → expect PASS

  **REFACTOR**: No refactoring needed — changes are minimal.

  **Must NOT do**:
  - Do NOT change `MAX_PREDICTIONS` or `MAX_SUMMARIES`
  - Do NOT change the sort logic — it already handles negative numbers correctly
  - Do NOT touch `topic-preference-store.ts`
  - Do NOT change `predictor.ts` dedup logic — keeping higher confidence for dupes works for [-1, 1]

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Small, focused change — one line in predictor, one constant in pre-summarizer, one prompt string in index, plus test updates
  - **Skills**: `[]`
    - No specialized skills needed — pure TypeScript logic change
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI changes in this task

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Task 2)
  - **Parallel Group**: Wave 1 (with Task 2)
  - **Blocks**: Tasks 3, 4
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/predictor.ts:38-41` — Current clamping logic to change (`Math.max(0, Math.min(1, ...))`)
  - `src/features/predictive-preload/pre-summarizer.ts:17` — Current `MIN_CONFIDENCE = 0.6` constant to change
  - `src/features/predictive-preload/index.ts:218-222` — LLM system prompt to update with [-1, 1] range description

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:48-63` — Existing predictor sort test pattern to follow for new negative confidence tests
  - `src/features/predictive-preload/predictive-preload.test.ts:174-179` — Existing MIN_CONFIDENCE filter test to update threshold
  - `src/infra/recommendation/topic-preference-store.test.ts:264-268` — Shows weight converges to -1.0 after negative signals (proof the range is designed for [-1, 1])

  **Context References**:
  - `src/infra/recommendation/topic-preference-store.ts:50-51` — The `isOpposing` check that relies on negative weights existing — this is WHY the clamp fix matters

  **Acceptance Criteria**:

  - [ ] Test: confidence -0.5 → output -0.5 (preserved, not clamped to 0)
  - [ ] Test: confidence -2.0 → output -1.0 (clamped at lower bound)
  - [ ] Test: confidence 1.5 → output 1.0 (upper bound unchanged)
  - [ ] Test: [-0.3, 0.9, 0.4] sorted to [0.9, 0.4, -0.3]
  - [ ] Test: predictions with confidence 0.2 filtered out by MIN_CONFIDENCE 0.3
  - [ ] Test: predictions with negative confidence filtered out by MIN_CONFIDENCE
  - [ ] LLM system prompt contains "relevance score from -1" and "to 1"
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → ALL PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: All predictor and pre-summarizer tests pass
    Tool: Bash (bun test)
    Preconditions: None
    Steps:
      1. Run: bun test src/features/predictive-preload/predictive-preload.test.ts
      2. Assert: exit code 0
      3. Assert: output contains "0 fail"
      4. Assert: output contains test names for negative confidence cases
    Expected Result: All tests pass including new negative confidence tests
    Failure Indicators: Non-zero exit code, "FAIL" in output
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `fix(predictive-preload): change confidence range from [0,1] to [-1,1] and lower MIN_CONFIDENCE to 0.3`
  - Files: `predictor.ts`, `pre-summarizer.ts`, `index.ts`, `predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts`

---

- [ ] 2. Multi-Prediction Bubble State & Controller

  **What to do**:

  **RED** (write failing tests first):
  - In `predictive-preload.test.ts`, update `describe('UpNextBubbleController')`:
    - Update `BubbleState` type expectations: `prediction` → `predictions: Prediction[]`, `summary` → `summaries: Map<string, string>` or matched pairs
    - Test: `show()` accepts array of `{prediction, summary}` pairs
    - Test: initial state has `predictions: []` and `summaries` empty
    - Test: `show([{pred1, sum1}, {pred2, sum2}])` → state has 2 predictions visible
    - Test: `navigate(url)` calls `onNavigate` with specific URL
    - Test: `navigate(url)` when URL not in predictions → no-op
    - Test: `dismiss(url)` calls `onDismiss` with the specific prediction matching that URL
    - Test: `dismiss(url)` removes that prediction from state; remaining predictions stay visible
    - Test: dismiss last remaining prediction → bubble hides (`visible: false`)
    - Test: `dismiss(url)` on already-dismissed URL → no-op
    - Test: show after all dismissed → stays hidden (until reset)
    - Test: `reset()` clears dismissed state for new page
    - Test: show with single prediction → works correctly (no empty slots)
  - Run: `bun test src/features/predictive-preload/predictive-preload.test.ts` → expect FAIL

  **GREEN** (implement minimum to pass):
  - `up-next-bubble.ts`: Update interfaces and controller:
    ```typescript
    // Updated BubbleState
    export interface BubbleItem {
      prediction: Prediction;
      summary: string;
    }

    export interface BubbleState {
      visible: boolean;
      items: BubbleItem[];
      dismissed: boolean;  // whole-bubble dismissed flag
    }

    // Updated controller interface
    export interface UpNextBubbleController {
      getState: () => BubbleState;
      show: (items: BubbleItem[]) => void;
      navigate: (url: string) => void;
      dismiss: (url: string) => void;
      reset: () => void;
    }

    // Updated deps
    export interface BubbleDeps {
      onNavigate: (url: string) => void;
      onDismiss: (prediction: Prediction) => void;
    }
    ```
  - Implement controller logic:
    - `show(items)`: Set `items`, `visible: true` if not dismissed
    - `navigate(url)`: Find item by URL, call `deps.onNavigate(url)`
    - `dismiss(url)`: Find item by URL, call `deps.onDismiss(prediction)`, remove from items. If items empty → `visible: false`, `dismissed: true`
    - `reset()`: Clear all state
  - Run: `bun test src/features/predictive-preload/predictive-preload.test.ts` → expect PASS

  **REFACTOR**: No refactoring needed.

  **Must NOT do**:
  - Do NOT convert controller factory to a class
  - Do NOT add animation or transition logic
  - Do NOT change the `BubbleDeps` callback signatures beyond what's needed (url parameter for navigate/dismiss)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Interface change + state logic update in a single small file (84 lines)
  - **Skills**: `[]`
    - No specialized skills needed — pure TypeScript state logic
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No visual/DOM work in this task (that's Task 3)

  **Parallelization**:
  - **Can Run In Parallel**: YES (with Task 1)
  - **Parallel Group**: Wave 1 (with Task 1)
  - **Blocks**: Tasks 3, 4
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/up-next-bubble.ts:1-83` — ENTIRE FILE — the current controller factory to modify. Follow existing pattern: factory function returning object of methods, closure over state
  - `src/features/predictive-preload/up-next-bubble.ts:23-28` — Current `initialState()` pattern to extend with array

  **Type References**:
  - `src/features/predictive-preload/predictor.ts:1-5` — `Prediction` interface (url, title, confidence) — used in BubbleItem

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:212-298` — Existing UpNextBubbleController tests to update. Follow the `state()` helper pattern and test structure.

  **Acceptance Criteria**:

  - [ ] `BubbleState.items` is `BubbleItem[]` (not single `prediction`/`summary`)
  - [ ] `show()` accepts `BubbleItem[]`
  - [ ] `navigate(url)` calls `onNavigate` with the correct URL
  - [ ] `dismiss(url)` calls `onDismiss` with the matching prediction and removes that item
  - [ ] Dismissing last item hides bubble and sets `dismissed: true`
  - [ ] Show with 1 item works correctly
  - [ ] Show after all dismissed → stays hidden until `reset()`
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "UpNextBubbleController"` → ALL PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Bubble controller tests pass with multi-prediction state
    Tool: Bash (bun test)
    Preconditions: Task 2 implementation complete
    Steps:
      1. Run: bun test src/features/predictive-preload/predictive-preload.test.ts --filter "UpNextBubbleController"
      2. Assert: exit code 0
      3. Assert: output contains "0 fail"
    Expected Result: All controller tests pass
    Failure Indicators: Non-zero exit code, type errors, state assertion failures
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(predictive-preload): update bubble controller to support multiple predictions with per-item controls`
  - Files: `up-next-bubble.ts`, `predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "UpNextBubbleController"`

---

- [ ] 3. Stacked List DOM Rendering + URL-Based Matching + Wiring

  **What to do**:

  **RED** (write failing tests first):
  - Update `describe('predictive-preload mount/unmount wiring')` tests:
    - Test: `mount runs prediction pipeline and shows up-next bubble` — assert bubble contains multiple `[data-role="up-next-item"]` elements, each with title, summary, open button, and dismiss button
    - Test: URL-based matching — mock LLM to return predictions [A, B], mock fetchPageViaTab to fail for A, succeed for B. Assert bubble shows ONLY B (not A without summary, not B's summary paired with A's title)
    - Test: clicking per-item "Open" button calls `sendMessage('openBackgroundTab', { url })` with that item's URL
    - Test: clicking per-item dismiss "×" calls `sendMessage('reportSignal', ...)` with that item's prediction, and that item is removed from DOM
    - Test: dismissing all items hides the bubble
    - Test: single prediction renders correctly (1 item, no empty slots)
    - Test: engagement signal sent on navigate includes correct topics for the navigated prediction
  - Run: `bun test src/features/predictive-preload/predictive-preload.test.ts` → expect FAIL

  **GREEN** (implement minimum to pass):

  **DOM changes in `index.ts`** — update `createBubbleElement()`:
  - Remove the single title/summary/actions structure
  - Create a container div with `data-predictive-preload-bubble="true"`
  - Add a header "Up Next" label at top
  - Create a `[data-role="up-next-items"]` container for the stacked list
  - Each item is a `[data-role="up-next-item"]` div containing:
    - `[data-role="item-title"]` — prediction title
    - `[data-role="item-summary"]` — summary text
    - `[data-role="item-open"]` button — "Open" (calls `controller.navigate(url)`)
    - `[data-role="item-dismiss"]` button — "×" (calls `controller.dismiss(url)`, then re-renders)
  - Keep existing inline style approach. Follow the warm gradient background, border-radius, shadow patterns.
  - Style each item with subtle separator (e.g., `border-bottom: 1px solid rgba(36, 54, 81, 0.1)`) except last item

  **Update `renderBubble()`**:
  - Get state from controller
  - If `!state.visible || state.items.length === 0` → hide bubble, clear items container
  - Otherwise: iterate `state.items`, create/update DOM for each item
  - Show bubble

  **Update `initialize()` in `index.ts`**:
  - After getting `predictions` and `summaries`, match by URL:
    ```typescript
    const summaryMap = new Map(summaries.map(s => [s.url, s]));
    const items: BubbleItem[] = predictions
      .filter(p => summaryMap.has(p.url))
      .map(p => ({ prediction: p, summary: summaryMap.get(p.url)!.summary }));
    ```
  - If `items.length === 0` → return (no predictions with summaries)
  - Call `controller.show(items)`

  **Update `onNavigate` callback**:
  - Change from `(url) => void sendMessage('openBackgroundTab', { url })` to accept the URL parameter from `controller.navigate(url)`
  - Send positive engagement signal for topics of the navigated prediction

  **Update `onDismiss` callback**:
  - Already receives `prediction` — sends bounce signal for that specific prediction. No change needed to signal logic.
  - After dismiss, call `renderBubble(bubbleElement)` to re-render with removed item

  - Run: `bun test src/features/predictive-preload/predictive-preload.test.ts` → expect PASS

  **REFACTOR**: Clean up any dead code from old single-prediction rendering.

  **Must NOT do**:
  - Do NOT add scroll behavior or max-height constraints
  - Do NOT add animation or transitions
  - Do NOT add confidence score display in the UI
  - Do NOT change pre-summarizer internals (keep sequential fetch)
  - Do NOT use Shadow DOM or component frameworks

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Touches DOM rendering, wiring logic, and URL-matching — multiple concerns in a 366-line file
  - **Skills**: `["frontend-ui-ux"]`
    - `frontend-ui-ux`: DOM element creation, inline styling, stacked list layout
  - **Skills Evaluated but Omitted**:
    - `playwright`: No browser testing needed — tests use linkedom + mocks

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 2 (sequential after Wave 1)
  - **Blocks**: Task 4
  - **Blocked By**: Tasks 1, 2

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/index.ts:50-110` — Current `createBubbleElement()` function — follow exact inline style and `document.createElement` patterns for the new stacked list
  - `src/features/predictive-preload/index.ts:112-131` — Current `renderBubble()` function — update to handle array of items
  - `src/features/predictive-preload/index.ts:133-175` — Current `initialize()` function — update prediction-summary matching to use URL map instead of index

  **Type References**:
  - `src/features/predictive-preload/up-next-bubble.ts` — Updated `BubbleItem`, `BubbleState`, `UpNextBubbleController` from Task 2
  - `src/features/predictive-preload/pre-summarizer.ts:4-8` — `PreSummary` interface (url, title, summary) used for URL matching

  **API References**:
  - `src/infra/messaging/rpc.ts:sendMessage` — Used for `openBackgroundTab`, `reportSignal`, `bufferEngagementEvent`
  - `src/infra/messaging/contracts.ts:UserSignal` — Interface for bounce signals sent on dismiss

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:331-698` — Existing wiring tests. Follow `installDom()`, `flushMicrotasks()`, and `sendMessageStub` patterns.
  - `src/features/predictive-preload/predictive-preload.test.ts:368-383` — `'mount runs prediction pipeline'` test — primary test to update for multi-prediction assertion

  **Acceptance Criteria**:

  - [ ] Bubble contains `[data-role="up-next-item"]` elements (1-3 depending on predictions)
  - [ ] Each item has `[data-role="item-title"]`, `[data-role="item-summary"]`, `[data-role="item-open"]`, `[data-role="item-dismiss"]`
  - [ ] Predictions matched to summaries by URL (not index) — test: prediction A fetch fails, only B shown
  - [ ] Per-item "Open" opens correct URL via `sendMessage('openBackgroundTab', { url })`
  - [ ] Per-item "×" sends bounce signal for ONLY that prediction
  - [ ] Per-item "×" removes that item from DOM; remaining items stay visible
  - [ ] Dismissing last item hides the bubble entirely
  - [ ] Single prediction renders correctly with 1 item
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → ALL PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Full predictive-preload test suite passes
    Tool: Bash (bun test)
    Preconditions: Tasks 1, 2, 3 all implemented
    Steps:
      1. Run: bun test src/features/predictive-preload/predictive-preload.test.ts
      2. Assert: exit code 0
      3. Assert: output contains "0 fail"
      4. Assert: test count is higher than before (new tests added)
    Expected Result: All tests pass including multi-prediction wiring
    Failure Indicators: Non-zero exit code, DOM assertion failures, sendMessage call mismatches
    Evidence: Terminal output captured

  Scenario: URL-matching correctness verified
    Tool: Bash (bun test)
    Preconditions: Task 3 implementation complete
    Steps:
      1. Run: bun test src/features/predictive-preload/predictive-preload.test.ts --filter "URL"
      2. Assert: exit code 0
      3. Assert: test that mocks fetch failure for prediction A shows only prediction B
    Expected Result: Predictions never paired with wrong summaries
    Failure Indicators: Title/summary mismatch in assertions
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(predictive-preload): render stacked multi-prediction bubble with per-item controls and URL-based matching`
  - Files: `index.ts`, `predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts`

---

- [ ] 4. Wiring Test Restructure & Final Integration Verification

  **What to do**:

  **Review and fix** any remaining test fragility:
  - The existing wiring test `'wires LLM sendMessage dependencies with predictive-preload payloads'` (line 420-469) checks exact call indices (`sendMessageStub.mock.calls[1]`, `calls[3]`). With multi-prediction (2-3 summaries), call count increases.
  - Restructure these assertions to check **semantics** instead of **exact indices**:
    - Find the `requestCompletion` call whose system message contains "prediction" (the prediction call)
    - Find the `requestCompletion` call(s) whose system message contains "Summarize" (the summary calls)
    - Find `fetchPageViaTab` call(s) — may be 1-3 depending on predictions
    - Assert payload shapes and content, not positions
  - Update `expect(sendMessageStub).toHaveBeenCalledTimes(4)` → use a dynamic assertion or remove exact count check
  - Verify test `'preferences are fetched and included in LLM prediction prompt'` still works
  - Verify test `'graceful degradation when preferences fail'` still works
  - Verify test `'unmount resets runtime refs by clearing cache for remount'` → update call count assertions
  - Run full suite: `bun test src/features/predictive-preload/predictive-preload.test.ts` → ALL PASS
  - Run full project tests on changed files: `bun test src/features/predictive-preload/` → ALL PASS

  **Must NOT do**:
  - Do NOT reduce test coverage — every existing behavior must still be tested
  - Do NOT remove tests — restructure them
  - Do NOT add integration tests that require a running browser

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Careful test restructuring requiring understanding of the full wiring pipeline and mock patterns
  - **Skills**: `[]`
    - No specialized skills needed — test code restructuring
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: Not relevant for test logic

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3 (final, sequential)
  - **Blocks**: None (final task)
  - **Blocked By**: Tasks 1, 2, 3

  **References**:

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:420-469` — `'wires LLM sendMessage dependencies'` — PRIMARY test to restructure. Currently checks `mock.calls[1]`, `mock.calls[3]` by index.
  - `src/features/predictive-preload/predictive-preload.test.ts:564-597` — `'unmount resets runtime refs'` — checks `sendMessageStub).toHaveBeenCalledTimes(8)` which will change
  - `src/features/predictive-preload/predictive-preload.test.ts:599-613` — `'preferences are fetched and included'` — checks call index for prediction payload
  - `src/features/predictive-preload/predictive-preload.test.ts:650-665` — `'fetchPageViaTab used for pre-summarization'` — checks `mock.calls[3]` by index

  **Pattern References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:337-351` — `sendMessageStub.mockImplementation` pattern — understand how the mock returns different values based on message type

  **Acceptance Criteria**:

  - [ ] No wiring test uses hardcoded `mock.calls[N]` index access
  - [ ] Wiring tests assert message types and payload shapes semantically
  - [ ] All existing test behaviors preserved (no coverage regression)
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → ALL PASS (0 failures)
  - [ ] `bun test src/features/predictive-preload/` → ALL PASS (includes page-topic-extractor tests)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Full test suite passes with no regressions
    Tool: Bash (bun test)
    Preconditions: All 4 tasks implemented
    Steps:
      1. Run: bun test src/features/predictive-preload/
      2. Assert: exit code 0
      3. Assert: output contains "0 fail"
      4. Assert: all describe blocks present (Predictor, PreSummarizer, UpNextBubbleController, mount/unmount wiring)
    Expected Result: Complete test suite passes
    Failure Indicators: Any test failure, missing test blocks
    Evidence: Terminal output captured

  Scenario: No hardcoded call indices remain in wiring tests
    Tool: Bash (grep)
    Preconditions: Task 4 complete
    Steps:
      1. Run: grep -n "mock.calls\[" src/features/predictive-preload/predictive-preload.test.ts
      2. Assert: no matches found (all index-based access replaced with semantic checks)
    Expected Result: Zero matches for hardcoded call index patterns
    Failure Indicators: Any remaining mock.calls[N] patterns
    Evidence: Grep output captured
  ```

  **Commit**: YES
  - Message: `refactor(predictive-preload): restructure wiring tests to use semantic assertions instead of call indices`
  - Files: `predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/`

---

## Commit Strategy

| After Task | Message | Files | Verification |
|------------|---------|-------|--------------|
| 1 | `fix(predictive-preload): change confidence range from [0,1] to [-1,1] and lower MIN_CONFIDENCE to 0.3` | predictor.ts, pre-summarizer.ts, index.ts, predictive-preload.test.ts | `bun test src/features/predictive-preload/predictive-preload.test.ts` |
| 2 | `feat(predictive-preload): update bubble controller to support multiple predictions with per-item controls` | up-next-bubble.ts, predictive-preload.test.ts | `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "UpNextBubbleController"` |
| 3 | `feat(predictive-preload): render stacked multi-prediction bubble with per-item controls and URL-based matching` | index.ts, predictive-preload.test.ts | `bun test src/features/predictive-preload/predictive-preload.test.ts` |
| 4 | `refactor(predictive-preload): restructure wiring tests to use semantic assertions instead of call indices` | predictive-preload.test.ts | `bun test src/features/predictive-preload/` |

---

## Success Criteria

### Verification Commands
```bash
bun test src/features/predictive-preload/  # Expected: ALL PASS, 0 failures
```

### Final Checklist
- [ ] Confidence clamped to [-1, 1] (negative values preserved)
- [ ] LLM prompt describes [-1, 1] relevance score range
- [ ] MIN_CONFIDENCE = 0.3
- [ ] Bubble renders stacked list of 1-3 predictions
- [ ] Each item has per-item Open and Dismiss buttons
- [ ] Predictions matched to summaries by URL (not index)
- [ ] Per-item dismiss sends bounce only for that prediction
- [ ] Dismissing last item hides bubble
- [ ] No changes outside `src/features/predictive-preload/`
- [ ] No new files created
- [ ] All tests pass with TDD (RED-GREEN-REFACTOR)
