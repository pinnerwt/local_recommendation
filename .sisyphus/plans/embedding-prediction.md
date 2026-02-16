# Replace LLM Prediction Scoring with Embedding-Based Cosine Similarity

## TL;DR

> **Quick Summary**: Replace unreliable LLM-hallucinated confidence scores in predictive-preload and recommendation scorer with mathematically grounded embedding cosine similarity, using the existing local embedder (`all-MiniLM-L6-v2`) and `topicPreferenceStore.score()` infrastructure already in the codebase.
>
> **Deliverables**:
> - Embedding-based predictor replacing LLM prediction call
> - Scorer with removed `batchLlmScore` and redistributed weights
> - Pre-summarizer limited to top-1 only
> - Bubble UI showing title-only for items 2-3
>
> **Estimated Effort**: Medium
> **Parallel Execution**: YES - 3 waves
> **Critical Path**: Task 1 → Task 2 → Task 3 → Task 5

---

## Context

### Original Request
User identified that the LLM prediction engine in `predictor.ts` asks an LLM to output confidence floats (`-1` to `1`), which is unreliable — LLMs have no math tooling and hallucinate these scores. The codebase already has embedding-based scoring infrastructure (`denseCosineSimilarity`, `topicPreferenceStore.score()`, local embedder) that provides mathematically grounded similarity scores. Replace LLM-based scoring with embedding-based scoring throughout.

### Interview Summary
**Key Discussions**:
- **Prediction scoring**: Replace LLM call with embedding cosine similarity + topic preference weighted average
- **Pre-summarization**: Keep LLM summary but only for top-1 prediction (cut from 3 calls to 1)
- **Bubble UI**: Show 3 items. Top-1 gets prose summary. Items 2-3 show title only.
- **Scorer scope**: Also remove `batchLlmScore` from `scorer.ts`, redistribute its 30% weight
- **contentTracker LLM call** (index.ts:331-345): Explicitly OUT of scope

**Research Findings**:
- `topic-preference-store.ts:87-121` already implements exact Top-K weighted cosine similarity scoring
- `page-topic-extractor.ts:132` builds cluster objects with embeddings internally but only returns `string[]` — embeddings not exposed
- `scorer.ts` weights: `0.3 relevance + 0.2 recency + 0.2 engagement + 0.3 llmScore`
- `ScoredCandidate.llmScore` field referenced in 7 files across the codebase
- Two `batchLlmScore` wiring sites: `handlers.ts:227-264` and `offscreen/main.ts:49-69`
- `initialize()` in `index.ts:180-183` filters items by `summaryMap.has()` — will silently drop items 2-3 if only top-1 gets summarized

### Metis Review
**Identified Gaps** (addressed):
- `page-topic-extractor` doesn't expose cluster embeddings → Task 1 adds `extractTopicClusters()` method
- `initialize()` filter kills items without summaries → Task 3 restructures the wiring
- Short/generic link text ("Read more", "→") produces garbage embeddings → Task 2 adds minimum text length filter
- Cosine similarity range (0.1–0.7 typical) vs MIN_CONFIDENCE threshold (0.3) → Task 4 adjusts threshold
- `ScoredCandidate.llmScore` serialized in checkpoints → Task 6 keeps field as `0`, invalidates stale checkpoints
- `PredictorDeps.llmPredict` name misleading after refactor → Task 2 renames to `rankLinks`

---

## Work Objectives

### Core Objective
Replace LLM-hallucinated confidence scores with mathematically grounded embedding cosine similarity scoring across predictive-preload and recommendation scorer, while reducing total LLM calls from 4+ to 1.

### Concrete Deliverables
- `page-topic-extractor.ts`: New `extractTopicClusters()` method exposing cluster embeddings
- `predictor.ts`: New `PredictorDeps` interface using `rankLinks` (embedding-based) instead of `llmPredict`
- `index.ts`: Rewired prediction pipeline (embedding path), restructured `initialize()` for items without summaries
- `pre-summarizer.ts`: `MAX_SUMMARIES = 1`
- `up-next-bubble.ts`: `BubbleItem.summary` optional; `renderBubble` conditionally renders summary div
- `scorer.ts`: `batchLlmScore` removed from deps, weights redistributed to `0.5/0.25/0.25`, `llmScore` hardcoded to `0`
- `handlers.ts`: `scoreCandidatesWithLlm` function removed
- `offscreen/main.ts`: Inline `batchLlmScore` wiring removed
- All existing tests updated + new embedding-path tests added

### Definition of Done
- [ ] `bun test src/features/predictive-preload/` → all pass
- [ ] `bun test src/infra/recommendation/engine.test.ts` → all pass
- [ ] `bun test src/test-integration/integration.test.ts` → all pass
- [ ] Zero `requestCompletion` calls for prediction (only summarization top-1 remains)
- [ ] `bun test` (full suite) → all pass

### Must Have
- Embedding-based scoring produces same `Prediction` interface output (`{url, title, confidence}`)
- Minimum link text length filter to skip garbage anchor text
- Backward-compatible `ScoredCandidate` interface (keep `llmScore` field, set to `0`)
- Top-1 LLM summarization still works
- All 3 items still render in bubble (top-1 with summary, 2-3 title-only)

### Must NOT Have (Guardrails)
- DO NOT touch `contentTracker` LLM call at `index.ts:331-345` — out of scope
- DO NOT rename `cosineSimilarity` in `scorer.ts` — sparse vector function, different purpose from `denseCosineSimilarity`
- DO NOT add embedding cache layer — premature optimization
- DO NOT redesign checkpoint storage format — just invalidate stale ones
- DO NOT change `BubbleState` or `UpNextBubbleController` interfaces beyond making `BubbleItem.summary` optional
- DO NOT add new settings/config UI for embedding thresholds — use hardcoded constants
- DO NOT modify `filter.ts` or `pipeline.ts` internals
- DO NOT change the `Prediction` interface shape

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks verified by running commands. No manual testing.

### Test Decision
- **Infrastructure exists**: YES (`bun:test`, linkedom for DOM)
- **Automated tests**: TDD (mandated by AGENTS.md)
- **Framework**: `bun test`

### TDD Structure

Each TODO follows RED-GREEN-REFACTOR:
1. **RED**: Write failing test first (`bun test [file]` → FAIL)
2. **GREEN**: Implement minimum code to pass (`bun test [file]` → PASS)
3. **REFACTOR**: Clean up while keeping green (`bun test [file]` → PASS)

### Agent-Executed QA Scenarios (MANDATORY — ALL tasks)

All verification via `bun test` commands. Integration wiring tests verify the full pipeline via mocked `sendMessage`.

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately):
├── Task 1: Expose cluster embeddings from page-topic-extractor [no deps]
├── Task 4: Reduce pre-summarizer to top-1 [no deps]
└── Task 6: Remove batchLlmScore from scorer [no deps]

Wave 2 (After Wave 1):
├── Task 2: Rewrite predictor with embedding scoring [depends: 1]
├── Task 5: Make bubble summary optional, title-only for 2-3 [depends: 4]
└── Task 7: Clean up handlers.ts + offscreen/main.ts wiring [depends: 6]

Wave 3 (After Wave 2):
└── Task 3: Rewire index.ts initialize() pipeline [depends: 2, 4, 5]

Critical Path: Task 1 → Task 2 → Task 3
Parallel Speedup: ~50% faster than sequential
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 2, 3 | 4, 6 |
| 2 | 1 | 3 | 5, 7 |
| 3 | 2, 4, 5 | None | None (final) |
| 4 | None | 3, 5 | 1, 6 |
| 5 | 4 | 3 | 2, 7 |
| 6 | None | 7 | 1, 4 |
| 7 | 6 | None | 2, 5 |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Dispatch |
|------|-------|---------------------|
| 1 | 1, 4, 6 | 3 parallel agents |
| 2 | 2, 5, 7 | 3 parallel agents after Wave 1 |
| 3 | 3 | 1 agent, final integration |

---

## TODOs

- [ ] 1. Expose cluster embeddings from `page-topic-extractor.ts`

  **What to do**:
  - **RED**: Write test for new `extractTopicClusters()` method that returns `Array<{ label: string; embedding: number[] }>` — assert it returns cluster representatives with their 384-dim embeddings, limited to `MAX_TOPICS` (5) clusters, sorted by cluster size descending
  - **GREEN**: Add `extractTopicClusters()` to `EmbeddingPageTopicExtractor` interface and implementation. The internal `clusters` array at line 132 already has the data — expose it through the new method. Keep existing `extractTopics()` unchanged.
  - **REFACTOR**: Clean up, ensure both methods share the same clustering logic without duplication

  **Must NOT do**:
  - DO NOT change the existing `extractTopics()` return type or behavior
  - DO NOT change `PageTopicExtractor` base interface (only `EmbeddingPageTopicExtractor`)
  - DO NOT change `CLUSTER_THRESHOLD` (0.7) or `MAX_TOPICS` (5)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single file change, well-scoped method addition, clear pattern to follow
  - **Skills**: [`git-master`]
    - `git-master`: For atomic commit of this change

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 4, 6)
  - **Blocks**: Tasks 2, 3
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/page-topic-extractor.ts:119-161` — The existing `createEmbeddingPageTopicExtractor` function. The `clusters` array at line 132 already contains `{ representative: string, members: string[], embedding: number[] }`. The new method just needs to expose `representative` and `embedding` from this array.
  - `src/features/predictive-preload/page-topic-extractor.ts:9-19` — The existing interface definitions. Add `extractTopicClusters` to `EmbeddingPageTopicExtractor` interface following the same pattern as `extractTopics`.

  **API/Type References**:
  - `src/infra/recommendation/topic-preference-store.ts:24-28` — `denseCosineSimilarity()` function used in clustering. The embeddings returned by the new method must be compatible with this function (same dimensionality from the embedder).

  **Test References**:
  - `src/features/predictive-preload/page-topic-extractor.test.ts` — Existing tests for the extractor. Add new `describe('extractTopicClusters')` block following the same mock patterns for `embed`.

  **Acceptance Criteria**:

  - [ ] Test file updated: `src/features/predictive-preload/page-topic-extractor.test.ts`
  - [ ] Tests cover: returns cluster representatives with embeddings, respects MAX_TOPICS limit, returns empty array when no candidates, returns fewer than MIN_CANDIDATES_FOR_EMBEDDING candidates without clustering
  - [ ] `bun test src/features/predictive-preload/page-topic-extractor.test.ts` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: extractTopicClusters returns embeddings with cluster labels
    Tool: Bash (bun test)
    Preconditions: Tests written and implementation done
    Steps:
      1. bun test src/features/predictive-preload/page-topic-extractor.test.ts
      2. Assert: all tests pass including new extractTopicClusters tests
      3. Assert: zero failures, zero skipped
    Expected Result: All tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(predictive-preload): expose cluster embeddings from page-topic-extractor`
  - Files: `src/features/predictive-preload/page-topic-extractor.ts`, `src/features/predictive-preload/page-topic-extractor.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/page-topic-extractor.test.ts`

---

- [ ] 2. Rewrite predictor with embedding-based scoring

  **What to do**:
  - **RED**: Write tests for the new embedding-based prediction flow:
    - Test: `rankLinks` dep is called with outgoing links and page cluster embeddings
    - Test: Links scored by `pageSimilarity × 0.6 + preferenceScore × 0.4` (page relevance dominant, preference as secondary signal)
    - Test: Links with text shorter than 8 chars are filtered out before scoring
    - Test: Generic anchor text ("Read more", "Click here", "→", "Next", "Previous") is filtered out
    - Test: Results sorted by score descending, top 3 returned
    - Test: Output conforms to `Prediction` interface (`{url, title, confidence}`)
    - Test: Empty outgoing links returns empty array
    - Test: When no cluster embeddings available (all filtered), falls back to preference-only scoring
  - **GREEN**: Rewrite `Predictor` class and `PredictorDeps` interface:
    - Rename `llmPredict` → `rankLinks` in `PredictorDeps`
    - New dep signature: `rankLinks: (links: Array<{url: string; text: string}>, clusterEmbeddings: number[][], topicPreferences: Record<string, number>) => Promise<Prediction[]>`
    - Or simpler: keep `predict(context: PredictionContext)` signature, but internally `PredictorDeps` changes to `embedTexts: (texts: string[]) => Promise<number[][]>` and `scoreTopics: (topics: string[]) => Promise<number>`
    - Scoring formula per link: `confidence = w_page × cosineSim(linkEmbed, avgClusterEmbed) + w_pref × normalizedPrefScore`
    - Weights: `w_page = 0.6`, `w_pref = 0.4`
    - Clamp confidence to `[-1, 1]` (keep existing behavior)
    - Filter: skip links where `text.trim().length < 8`
    - Dedupe by URL, sort descending, take top 3
  - **REFACTOR**: Ensure the Predictor class stays clean with single responsibility

  **Must NOT do**:
  - DO NOT change the `Prediction` interface (`{url, title, confidence}`)
  - DO NOT change `PredictionContext` interface
  - DO NOT add any `requestCompletion` / LLM calls
  - DO NOT change `MAX_PREDICTIONS` (3)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Core algorithm rewrite with multiple edge cases, requires understanding of embedding math and careful interface design
  - **Skills**: [`git-master`]
    - `git-master`: For atomic commit

  **Parallelization**:
  - **Can Run In Parallel**: YES (within Wave 2)
  - **Parallel Group**: Wave 2 (with Tasks 5, 7)
  - **Blocks**: Task 3
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/topic-preference-store.ts:87-121` — The `score()` method: embeds topic → finds Top-K similar stored preferences → returns `Σ(sim × weight) / K`. This is the pattern for preference-based scoring.
  - `src/infra/recommendation/topic-preference-store.ts:24-28` — `denseCosineSimilarity(a, b)` — assumes pre-normalized vectors (dot product only), returns a float. Use this for comparing link embeddings against page cluster embeddings.
  - `src/features/predictive-preload/predictor.ts:21-52` — Current `Predictor` class. Keep the same public API (`predict(context)`) but change internal deps.
  - `src/features/predictive-preload/predictor.ts:1-13` — Current interfaces. `Prediction` stays unchanged. `PredictionContext` stays unchanged. Only `PredictorDeps` changes.

  **API/Type References**:
  - `src/features/predictive-preload/page-topic-extractor.ts` — `extractTopicClusters()` (from Task 1) returns `Array<{ label: string; embedding: number[] }>`. The `embedding` arrays are what the predictor compares link embeddings against.
  - `src/infra/embedding/local-embedder.ts:11` — `embed(texts: string[]): Promise<number[][]>` — the embedding function signature. Each vector is 384-dim, L2-normalized.

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:28-171` — Existing `describe('Predictor')` block with 9 tests. All reference `llmPredict` mock — these must be rewritten to mock embedding deps instead. Keep the same behavioral assertions (sorting, dedup, clamping, max 3).

  **Acceptance Criteria**:

  - [ ] `PredictorDeps.llmPredict` renamed/replaced with embedding-based deps
  - [ ] Tests cover: scoring formula, link text filtering, generic anchor filtering, empty inputs, preference fallback
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → PASS (all Predictor tests)
  - [ ] Zero `requestCompletion` references in `predictor.ts`

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Predictor tests all pass with embedding-based scoring
    Tool: Bash (bun test)
    Preconditions: Task 1 complete, page-topic-extractor exposes cluster embeddings
    Steps:
      1. bun test src/features/predictive-preload/predictive-preload.test.ts --filter "Predictor"
      2. Assert: all Predictor tests pass
      3. Assert: no test references llmPredict
    Expected Result: All predictor tests pass with new embedding deps
    Evidence: Terminal output captured

  Scenario: Short/generic link text filtered before embedding
    Tool: Bash (bun test)
    Preconditions: New test exists for link filtering
    Steps:
      1. bun test src/features/predictive-preload/predictive-preload.test.ts --filter "filter"
      2. Assert: links with text "→", "Read more", "Click here", text < 8 chars are excluded
    Expected Result: Filtering tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `refactor(predictive-preload): replace LLM prediction with embedding cosine similarity`
  - Files: `src/features/predictive-preload/predictor.ts`, `src/features/predictive-preload/predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts`

---

- [ ] 3. Rewire `index.ts` prediction pipeline and `initialize()` flow

  **What to do**:
  - **RED**: Write/update wiring tests:
    - Test: `mount` calls `embedTexts` for link scoring instead of `requestCompletion` with prediction prompt
    - Test: `requestCompletion` called at most 1 time (summarization only, not prediction)
    - Test: Items 2-3 appear in bubble even without summaries (no `summaryMap.has()` filter)
    - Test: Top-1 item has prose summary, items 2-3 have empty/undefined summary
    - Test: Pipeline still works when `extractTopicClusters()` returns empty (graceful degradation)
  - **GREEN**: Rewrite the wiring in `mount()`:
    - Replace LLM prediction block (lines 231-277) with embedding-based logic:
      1. Call `topicExtractor.extractTopicClusters()` to get page cluster embeddings
      2. Call `sendMessage('embedTexts', { texts: linkTexts })` to embed outgoing link texts
      3. Compute cosine similarity per link against cluster embeddings
      4. Call `sendMessage('getTopicPreferences')` (already done) for preference scoring
      5. Combine scores, produce `Prediction[]`
    - Restructure `initialize()` (lines 175-193):
      - Remove the `summaryMap.has()` filter on items
      - Build items array from all predictions
      - Only the first item gets a summary string from `preSummarizer`
      - Items 2-3 get `summary: undefined` (or empty string, depending on Task 5's approach)
  - **REFACTOR**: Clean up, ensure error handling is preserved

  **Must NOT do**:
  - DO NOT touch `contentTracker` wiring at lines 330-366
  - DO NOT change `onNavigate` or `onDismiss` callback wiring
  - DO NOT remove the `fetchPageViaTab` fallback in `preSummarizer` wiring (still used for top-1)
  - DO NOT change `topicExtractor` creation (lines 306-326)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Complex wiring changes across a 383-line file with many async dependencies, requires understanding of the full prediction pipeline
  - **Skills**: [`git-master`]
    - `git-master`: For atomic commit

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3 (solo)
  - **Blocks**: None (final integration task)
  - **Blocked By**: Tasks 2, 4, 5

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/index.ts:149-194` — Current `initialize()` function. Lines 162-168 build `PredictionContext`. Lines 170-173 call `predictor.predict()`. Lines 175-183 join predictions with summaries via `summaryMap.has()`. This join logic must be restructured.
  - `src/features/predictive-preload/index.ts:230-277` — Current LLM prediction wiring in `mount()`. This entire block (system prompt + JSON parse + validation) gets replaced with embedding calls.
  - `src/features/predictive-preload/index.ts:280-304` — Pre-summarizer wiring. Keep `llmSummarize` for top-1, but `MAX_SUMMARIES` change happens in Task 4.
  - `src/features/predictive-preload/index.ts:306-326` — Topic extractor creation. Now also need to call `topicExtractor.extractTopicClusters()` in the pipeline.

  **API/Type References**:
  - `src/features/predictive-preload/predictor.ts` — New `PredictorDeps` interface from Task 2. The wiring must supply embedding deps instead of LLM deps.
  - `src/features/predictive-preload/up-next-bubble.ts` — `BubbleItem` with optional `summary` from Task 5.
  - `src/infra/messaging/contracts.ts:188` — `embedTexts` message type.

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:439-998` — The `describe('predictive-preload mount/unmount wiring')` block. These tests mock `sendMessage` and verify the full pipeline. Tests that assert `requestCompletion` prediction calls must be rewritten to assert `embedTexts` calls instead. Tests that assert 3 summaries must be updated for top-1 only.

  **Acceptance Criteria**:

  - [ ] `requestCompletion` calls for prediction prompt → ZERO (no "prediction engine" system prompt)
  - [ ] `requestCompletion` calls for summarization → at most 1 (top-1 only)
  - [ ] `embedTexts` called for link text embedding
  - [ ] Items 2-3 render in bubble without summaries
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → PASS (all wiring tests)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Pipeline uses embeddings instead of LLM for prediction
    Tool: Bash (bun test)
    Preconditions: Tasks 1, 2, 4, 5 complete
    Steps:
      1. bun test src/features/predictive-preload/predictive-preload.test.ts --filter "wiring"
      2. Assert: all mount/unmount wiring tests pass
      3. Assert: no test asserts requestCompletion with "prediction" system prompt
    Expected Result: All wiring tests pass with embedding-based pipeline
    Evidence: Terminal output captured

  Scenario: Full predictive-preload test suite passes
    Tool: Bash (bun test)
    Steps:
      1. bun test src/features/predictive-preload/
      2. Assert: all tests pass across predictor, pre-summarizer, bubble, page-topic-extractor, wiring
    Expected Result: Zero failures
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `refactor(predictive-preload): rewire pipeline to use embedding-based prediction`
  - Files: `src/features/predictive-preload/index.ts`, `src/features/predictive-preload/predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/`

---

- [ ] 4. Reduce pre-summarizer to top-1 only

  **What to do**:
  - **RED**: Update existing test "rate-limits to top 3 predictions" → change expectation to top 1. Add new test: "only calls fetchAndExtract for single highest-confidence prediction"
  - **GREEN**: Change `MAX_SUMMARIES` from `3` to `1` in `pre-summarizer.ts:18`
  - **REFACTOR**: Verify all existing tests still pass with the new limit

  **Must NOT do**:
  - DO NOT change `MIN_CONFIDENCE` threshold (0.3) — the threshold recalibration concern from Metis applies to the *predictor* scores, not the summarizer. The predictor should output scores in a range that works with 0.3. If needed, adjust in Task 2's scoring formula instead.
  - DO NOT change the `PreSummary` interface
  - DO NOT change the caching logic

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single constant change + test update
  - **Skills**: [`git-master`]
    - `git-master`: For atomic commit

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 6)
  - **Blocks**: Tasks 3, 5
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/pre-summarizer.ts:17-18` — `MIN_CONFIDENCE = 0.3` and `MAX_SUMMARIES = 3`. Change `MAX_SUMMARIES` to `1`.
  - `src/features/predictive-preload/pre-summarizer.ts:24-56` — The `preSummarize()` method. The `.slice(0, MAX_SUMMARIES)` at line 28 handles the limit — the constant change is sufficient.

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:173-273` — `describe('PreSummarizer')` block. Test at line 245 ("rate-limits to top 3 predictions") must change expectation from 3 to 1. Test at line 225 ("only summarizes predictions with confidence > 0.3") assertion on `fetchAndExtract` call count changes from 3 to 1.

  **Acceptance Criteria**:

  - [ ] `MAX_SUMMARIES` constant changed from `3` to `1`
  - [ ] Test "rate-limits" expects 1 result, not 3
  - [ ] Test "confidence > 0.3" expects 1 fetchAndExtract call, not 3
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "PreSummarizer"` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Pre-summarizer limits to 1 summary
    Tool: Bash (bun test)
    Steps:
      1. bun test src/features/predictive-preload/predictive-preload.test.ts --filter "PreSummarizer"
      2. Assert: all PreSummarizer tests pass
      3. Assert: rate-limit test expects length 1
    Expected Result: All summarizer tests pass with top-1 limit
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with Task 5)
  - Message: `refactor(predictive-preload): limit pre-summarization to top-1 prediction`
  - Files: `src/features/predictive-preload/pre-summarizer.ts`, `src/features/predictive-preload/predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "PreSummarizer"`

---

- [ ] 5. Make bubble summary optional, title-only for items 2-3

  **What to do**:
  - **RED**: Write tests:
    - Test: `BubbleItem` with `summary: undefined` is accepted by controller
    - Test: `renderBubble` hides summary div when `item.summary` is undefined or empty
    - Test: `renderBubble` shows summary div when `item.summary` is present (existing behavior preserved)
    - Update existing bubble tests that construct `BubbleItem` with required summary — keep top-1 with summary, make 2-3 without
  - **GREEN**:
    - In `up-next-bubble.ts:4`: Change `summary: string` → `summary?: string` in `BubbleItem` interface
    - In `index.ts renderBubble()` (lines 98-146): Add conditional around summary div creation — only create and append if `item.summary` is truthy
  - **REFACTOR**: Ensure no empty whitespace gap in bubble when summary is absent

  **Must NOT do**:
  - DO NOT change `BubbleState` or `UpNextBubbleController` interfaces
  - DO NOT change `BubbleDeps` interface
  - DO NOT add any new DOM attributes or change existing data-role attributes
  - DO NOT change the bubble's fixed positioning or visual layout

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Interface change + conditional render, small scope
  - **Skills**: [`git-master`]
    - `git-master`: For atomic commit

  **Parallelization**:
  - **Can Run In Parallel**: YES (within Wave 2)
  - **Parallel Group**: Wave 2 (with Tasks 2, 7)
  - **Blocks**: Task 3
  - **Blocked By**: Task 4

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/up-next-bubble.ts:3-6` — `BubbleItem` interface. Change `summary: string` to `summary?: string`.
  - `src/features/predictive-preload/index.ts:98-146` — `renderBubble()` function. Lines 111-113 create and style the summary div unconditionally. Wrap in `if (item.summary)` check.

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:276-406` — `describe('UpNextBubbleController')`. Tests construct `BubbleItem` with `summary: 'Summary A'`. Some tests should be updated to include items without summary to verify controller handles them.
  - `src/features/predictive-preload/predictive-preload.test.ts:796-834` — "renders multiple predictions as stacked items" wiring test. Currently asserts all 3 items have summaries. Update: item 0 has summary, items 1-2 have no summary.

  **Acceptance Criteria**:

  - [ ] `BubbleItem.summary` is optional (`summary?: string`)
  - [ ] Bubble renders correctly with mix of items (some with summary, some without)
  - [ ] No empty whitespace div when summary is absent
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "Bubble"` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Bubble controller accepts items without summary
    Tool: Bash (bun test)
    Steps:
      1. bun test src/features/predictive-preload/predictive-preload.test.ts --filter "Bubble"
      2. Assert: all UpNextBubbleController tests pass
      3. Assert: items without summary are accepted and displayed
    Expected Result: All bubble tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with Task 4)
  - Message: `refactor(predictive-preload): make bubble summary optional for title-only items`
  - Files: `src/features/predictive-preload/up-next-bubble.ts`, `src/features/predictive-preload/index.ts` (renderBubble only), `src/features/predictive-preload/predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "Bubble"`

---

- [ ] 6. Remove `batchLlmScore` from scorer, redistribute weights

  **What to do**:
  - **RED**: Update existing scorer tests:
    - Test: `ScorerDeps` no longer requires `batchLlmScore`
    - Test: `totalScore = 0.5 * relevanceScore + 0.25 * recencyScore + 0.25 * engagementPrediction`
    - Test: `ScoredCandidate.llmScore` is always `0`
    - Test: Checkpoints with stale scorer version are invalidated (cleared)
    - Update all fixture constructions in `engine.test.ts` that reference `llmScore`
  - **GREEN**:
    - In `scorer.ts`: Remove `batchLlmScore` from `ScorerDeps` interface
    - Remove `const llmScores = await this.deps.batchLlmScore(batch)` call (line 80)
    - Change weights: `totalScore = 0.5 * relevanceScore + 0.25 * recencyScore + 0.25 * engagementPrediction`
    - Keep `llmScore: 0` in `ScoredCandidate` construction for backward compat
    - Add a version constant (e.g., `SCORER_VERSION = 2`) and include in checkpoint data. On `getCheckpoint()`, discard if version mismatch.
  - **REFACTOR**: Clean up any dead code paths that only existed for LLM scoring

  **Must NOT do**:
  - DO NOT remove `llmScore` field from `ScoredCandidate` interface (breaks too many files)
  - DO NOT rename `cosineSimilarity` function in scorer.ts
  - DO NOT change `computeRecencyScore` or `computeEngagementPrediction` logic
  - DO NOT change batch size constants

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Interface change propagating across 7 files, requires careful impact analysis via LSP
  - **Skills**: [`git-master`]
    - `git-master`: For atomic commit
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI changes in this task

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 4)
  - **Blocks**: Task 7
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/scorer.ts:59-108` — The `score()` method. Lines 80-92 are the scoring loop. Remove line 80 (`batchLlmScore` call), line 87 (`llmScore` extraction), line 92 (`0.3 * llmScore`). Replace with new weights.
  - `src/infra/recommendation/scorer.ts:12-17` — `ScorerDeps` interface. Remove `batchLlmScore` property.
  - `src/infra/recommendation/scorer.ts:4-10` — `ScoredCandidate` interface. Keep `llmScore: number` but always set to `0`.

  **Test References**:
  - `src/infra/recommendation/engine.test.ts:216` — Mock: `batchLlmScore: mock(async (candidates) => candidates.map(() => 0.5))`. Remove from mock deps.
  - `src/infra/recommendation/engine.test.ts:271-286` — Batch scoring test. Rewrite: no batchLlmScore calls, verify new weight formula.
  - `src/infra/recommendation/engine.test.ts:317,398,504,529,559,582` — `llmScore` in fixture data. Change all to `0`.
  - `src/test-integration/integration.test.ts:273` — `batchLlmScore` mock. Remove.

  **External References**:
  - Use `lsp_find_references` on `batchLlmScore` at `scorer.ts:14` to find all 5 wiring sites
  - Use `ast_grep_search` for `llmScore: $EXPR` to find all fixture constructions

  **Acceptance Criteria**:

  - [ ] `batchLlmScore` removed from `ScorerDeps` interface
  - [ ] `totalScore` formula: `0.5 * relevance + 0.25 * recency + 0.25 * engagement`
  - [ ] `llmScore` always `0` in `ScoredCandidate`
  - [ ] Stale checkpoints invalidated on version mismatch
  - [ ] `bun test src/infra/recommendation/engine.test.ts` → PASS
  - [ ] `bun test src/test-integration/integration.test.ts` → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Scorer tests pass with new weights
    Tool: Bash (bun test)
    Steps:
      1. bun test src/infra/recommendation/engine.test.ts
      2. Assert: all tests pass
      3. Assert: no test references batchLlmScore
    Expected Result: All engine tests pass with redistributed weights
    Evidence: Terminal output captured

  Scenario: Integration tests pass with scorer changes
    Tool: Bash (bun test)
    Steps:
      1. bun test src/test-integration/integration.test.ts
      2. Assert: all tests pass
    Expected Result: Integration suite green
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `refactor(recommendation): remove LLM scoring from scorer, redistribute weights to 0.5/0.25/0.25`
  - Files: `src/infra/recommendation/scorer.ts`, `src/infra/recommendation/engine.test.ts`, `src/test-integration/integration.test.ts`
  - Pre-commit: `bun test src/infra/recommendation/engine.test.ts && bun test src/test-integration/integration.test.ts`

---

- [ ] 7. Clean up `batchLlmScore` wiring in handlers.ts and offscreen/main.ts

  **What to do**:
  - **RED**: Verify any existing tests that exercise the handler/offscreen scoring wiring still pass without the LLM scorer dep (or update them)
  - **GREEN**:
    - In `handlers.ts`: Remove the `scoreCandidatesWithLlm` helper function (lines 227-264). Remove the `batchLlmScore` wiring in the scorer deps (lines 288-289). The scorer deps should no longer include `batchLlmScore`.
    - In `offscreen/main.ts`: Remove the inline `batchLlmScore` implementation (lines 49-69). Remove from scorer deps.
  - **REFACTOR**: Clean up any unused imports after removal

  **Must NOT do**:
  - DO NOT change any other handler registrations
  - DO NOT change the offscreen worker's other responsibilities
  - DO NOT remove the `requestCompletion` handler itself (still used by other features)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Delete dead code, straightforward cleanup
  - **Skills**: [`git-master`]
    - `git-master`: For atomic commit

  **Parallelization**:
  - **Can Run In Parallel**: YES (within Wave 2)
  - **Parallel Group**: Wave 2 (with Tasks 2, 5)
  - **Blocks**: None
  - **Blocked By**: Task 6

  **References**:

  **Pattern References**:
  - `src/entrypoints/background/handlers.ts:227-264` — `scoreCandidatesWithLlm()` function. DELETE entirely.
  - `src/entrypoints/background/handlers.ts:288-289` — Wiring: `batchLlmScore: async (candidates) => scoreCandidatesWithLlm(client, context, candidates)`. REMOVE this line from the deps object.
  - `src/entrypoints/offscreen/main.ts:49-69` — Inline `batchLlmScore` implementation. DELETE and remove from deps.

  **WHY Each Reference Matters**:
  - `handlers.ts:227-264`: This is the primary LLM scoring helper. It sends candidates to the LLM and parses scores. With `batchLlmScore` removed from `ScorerDeps` (Task 6), this function has no callers.
  - `handlers.ts:288-289`: This is where the scorer is wired with LLM scoring in the background service worker.
  - `offscreen/main.ts:49-69`: This is the offscreen document's scorer wiring, a parallel code path for the same functionality.

  **Acceptance Criteria**:

  - [ ] `scoreCandidatesWithLlm` function deleted from `handlers.ts`
  - [ ] `batchLlmScore` wiring removed from both `handlers.ts` and `offscreen/main.ts`
  - [ ] No TypeScript compilation errors after removal
  - [ ] `bun test` (full suite) → PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Full test suite passes after handler cleanup
    Tool: Bash (bun test)
    Steps:
      1. bun test
      2. Assert: all tests pass
      3. Assert: zero failures
    Expected Result: Clean test run
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with Task 6)
  - Message: `refactor(background): remove scoreCandidatesWithLlm dead code`
  - Files: `src/entrypoints/background/handlers.ts`, `src/entrypoints/offscreen/main.ts`
  - Pre-commit: `bun test`

---

## Commit Strategy

| After Task | Message | Key Files | Verification |
|------------|---------|-----------|--------------|
| 1 | `feat(predictive-preload): expose cluster embeddings from page-topic-extractor` | page-topic-extractor.ts | `bun test src/features/predictive-preload/page-topic-extractor.test.ts` |
| 2 | `refactor(predictive-preload): replace LLM prediction with embedding cosine similarity` | predictor.ts | `bun test src/features/predictive-preload/predictive-preload.test.ts` |
| 3 | `refactor(predictive-preload): rewire pipeline to use embedding-based prediction` | index.ts | `bun test src/features/predictive-preload/` |
| 4 | `refactor(predictive-preload): limit pre-summarization to top-1 prediction` | pre-summarizer.ts | `bun test src/features/predictive-preload/predictive-preload.test.ts` |
| 5 | `refactor(predictive-preload): make bubble summary optional for title-only items` | up-next-bubble.ts | `bun test src/features/predictive-preload/predictive-preload.test.ts` |
| 6 | `refactor(recommendation): remove LLM scoring from scorer, redistribute weights` | scorer.ts | `bun test src/infra/recommendation/engine.test.ts` |
| 7 | `refactor(background): remove scoreCandidatesWithLlm dead code` | handlers.ts, main.ts | `bun test` |

---

## Success Criteria

### Verification Commands
```bash
# Per-feature tests
bun test src/features/predictive-preload/     # All predictive-preload tests
bun test src/infra/recommendation/engine.test.ts  # Scorer tests
bun test src/test-integration/integration.test.ts  # Integration tests

# Full suite
bun test                                       # Expected: all pass, zero failures
```

### Final Checklist
- [ ] All "Must Have" present (embedding scoring, link filtering, Prediction interface unchanged, top-1 summary, bubble 3 items)
- [ ] All "Must NOT Have" absent (no contentTracker changes, no cosineSimilarity rename, no cache layer, no settings UI)
- [ ] All tests pass: `bun test` → zero failures
- [ ] LLM calls in predictive-preload reduced from 4+ to 1 (top-1 summarization only)
- [ ] `batchLlmScore` fully removed from scorer deps and wiring
