# Replace Keyword Extraction Pipeline with Paragraph-Level RAG

## TL;DR

> **Quick Summary**: Eliminate the entire NLP keyword extraction pipeline (unigram/bigram/consensus/clustering) across 5 features and replace with paragraph-level embedding — split page text into paragraphs using HTML-aware DOM traversal, embed each paragraph directly. Apply both-sides: page analysis (query) and preference storage (store). Fixes score normalization bug and removes 3 duplicated topic extraction implementations.
>
> **Deliverables**:
> - New HTML-aware paragraph splitter module
> - New embedding clustering shared utility
> - Fixed `scoreTopics` normalization (sum → average)
> - Rewritten `page-topic-extractor.ts` using paragraph RAG
> - Migrated content-filter, intent-labeling, discovery-feed, temporal-routines
> - Eliminated 1 LLM call (content-item-tracker topic extraction)
> - All existing tests updated + new tests for paragraph behavior
>
> **Estimated Effort**: Large
> **Parallel Execution**: YES — 4 waves
> **Critical Path**: Task 1 → Task 4 → Task 5 → Task 10

---

## Context

### Original Request
User identified that the keyword extraction pipeline in `page-topic-extractor.ts` (unigram/bigram frequency scoring, paragraph consensus boost, stopword filtering, embedding clustering) is unnecessary overhead. In classic RAG, you embed paragraphs directly — no preprocessing needed. User confirmed: N paragraphs → N embeddings → N candidates, both query and store sides, clean approach (no hybrid/fallback).

### Interview Summary
**Key Discussions**:
- Analyzed all 8 features (#2-#9) against #1's curated topic extraction process
- Identified #4 (Content Filter) and #7 (Intent Labeling) have duplicated primitive `extractTopicsFromText()` functions with 16-word stopword sets
- #5 (Discovery Feed) and #6 (Temporal Routines) use exact string frequency matching that breaks with paragraph content
- Catalogued all LLM calls (6 sites) and embedding calls (3 sites) across features #2-#9
- User confirmed: HTML-aware paragraph splitting, all 5 affected features in one plan

**Research Findings**:
- `all-MiniLM-L6-v2` (384-dim) handles asymmetric query/passage matching
- `scoreTopics` in `offscreen/main.ts:55-63` **sums** scores — breaks normalization when input count changes
- 3 exact-string-matching patterns in `background/index.ts` and `feed-assembly.ts` incompatible with paragraph content
- Content-item-tracker uses an LLM call for topic extraction that becomes unnecessary with paragraph RAG
- `vectorStore.score()` uses cosine similarity with top-3 weighted average — works with any embedding granularity
- No migration needed — AGENTS.md confirms no users yet

### Metis Review
**Identified Gaps** (addressed):
- **CRITICAL**: `scoreTopics` sums instead of averages — magnitude shifts with paragraph count. Fixed in Task 2.
- **CRITICAL**: `feed-assembly.ts:isExploratory()` uses exact string frequency — 100% exploratory with paragraphs. Fixed in Task 8.
- **CRITICAL**: `temporal-patterns.ts` uses exact string counting for topic aggregation — garbage output with paragraphs. Fixed in Task 9.
- **CRITICAL**: `background/index.ts:195,242` uses exact string matching for domain lookup — never matches paragraphs. Fixed in Task 9.
- **IMPORTANT**: `getTextContent()` returns plain text — HTML-aware splitting needs DOM element access. Fixed in Task 1 + Task 4.
- **IMPORTANT**: Paragraph count and length caps needed (model truncates at 512 tokens). Fixed in Task 1 constants.
- **MEDIUM**: Content filter sections may be too small for paragraph splitting — embed full section text as single chunk. Fixed in Task 6.
- **MEDIUM**: ~13 test files have keyword-style topic data needing updates. Addressed per-task.

---

## Work Objectives

### Core Objective
Replace the NLP keyword extraction pipeline with paragraph-level RAG embedding across all 5 affected features, applying both-sides (query + store), with HTML-aware paragraph splitting and proper score normalization.

### Concrete Deliverables
- `src/infra/extraction/paragraph-splitter.ts` — New HTML-aware paragraph splitter
- `src/infra/extraction/paragraph-splitter.test.ts` — Tests for paragraph splitter
- `src/infra/vector-store/embedding-cluster.ts` — Shared embedding clustering utility
- `src/infra/vector-store/embedding-cluster.test.ts` — Tests for clustering utility
- `src/entrypoints/offscreen/main.ts` — Fixed `scoreTopics` normalization
- `src/features/predictive-preload/page-topic-extractor.ts` — Rewritten with paragraph RAG
- `src/features/content-filter/index.ts` — Migrated, duplicated code removed
- `src/features/intent-labeling/index.ts` — Migrated, duplicated code removed
- `src/features/discovery-feed/feed-assembly.ts` — Embedding-based exploratory detection
- `src/features/temporal-routines/temporal-patterns.ts` — Embedding-based topic aggregation
- `src/entrypoints/background/index.ts` — Embedding-based domain matching
- All corresponding test files updated

### Definition of Done
- [ ] `bun test` — All test suites pass with 0 failures
- [ ] No `extractTopicsFromText` function exists in content-filter or intent-labeling
- [ ] No `STOPWORDS` set exists outside shared utility (if any remains)
- [ ] `scoreTopics` returns values in [-1, +1] range regardless of input count
- [ ] Discovery feed exploratory ratio ≈ 30% (not 100%) with paragraph-style topics

### Must Have
- HTML-aware paragraph splitting using DOM structure
- Both-sides paragraph embedding (query + preference store)
- Score normalization fix (average, not sum)
- Embedding-based replacement for all exact-string-matching patterns
- TDD — tests written before implementation for each task
- All existing test suites pass after migration

### Must NOT Have (Guardrails)
- **NO keyword extraction fallback** — user explicitly said "no hybrid, no keyword fallback"
- **NO changes to recommendation engine scoring weights** (0.5 relevance + 0.25 recency + 0.25 engagement) — only change the input to `scoreTopics`
- **NO changes to `VectorEntry` interface** or vector store `insert/score/search` signatures
- **NO changes to messaging contract signatures** — `scoreTopics({ topics: string[] })`, `bufferEngagementEvent({ topics: string[] })`, `embedTexts({ texts: string[] })` keep their shapes
- **NO new LLM calls** — this migration should reduce LLM calls (eliminate content-item-tracker's topic extraction LLM call)
- **NO full HTML parser** — use DOM traversal with `querySelectorAll`
- **NO changes to `invalidateOnModelChange()` behavior**
- **NO changes to the CUSUM detector or EMA weighting logic** in preference-batch-processor
- **NO semantic search features, summarization, or capabilities beyond replacing keyword extraction**
- **NO premature abstraction** — only extract shared utilities where 2+ consumers exist

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks in this plan MUST be verifiable WITHOUT any human action.

### Test Decision
- **Infrastructure exists**: YES — `bun test` with co-located `*.test.ts` files
- **Automated tests**: YES (TDD — mandated by AGENTS.md)
- **Framework**: `bun test`

### TDD Workflow Per Task

Each TODO follows RED-GREEN-REFACTOR:

**Task Structure:**
1. **RED**: Write failing test first
   - Test file: co-located `*.test.ts`
   - Command: `bun test [file]`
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
| Unit tests | Bash (`bun test`) | Run test file, assert 0 failures |
| Integration | Bash (`bun test`) | Run full test suite, assert 0 failures |
| Code removal | Bash (grep) | Verify deleted functions/constants don't exist |
| Score range | Bash (`bun test`) | Test asserts scoreTopics output ∈ [-1, +1] |

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately):
├── Task 1: HTML-aware paragraph splitter [no dependencies]
├── Task 2: Fix scoreTopics normalization [no dependencies]
└── Task 3: Extract embedding clustering utility [no dependencies]

Wave 2 (After Wave 1):
├── Task 4: Rewrite page-topic-extractor [depends: 1, 3]
├── Task 6: Migrate content-filter [depends: 2]
└── Task 7: Migrate intent-labeling [depends: 1]

Wave 3 (After Wave 2):
├── Task 5: Update predictive-preload wiring [depends: 4]
├── Task 8: Migrate feed-assembly [depends: 2, 3]
└── Task 9: Migrate temporal-routines + background [depends: 2, 3]

Wave 4 (After Wave 3):
└── Task 10: Full regression test pass [depends: all]

Critical Path: Task 1 → Task 4 → Task 5 → Task 10
Parallel Speedup: ~50% faster than sequential
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 4, 7 | 2, 3 |
| 2 | None | 6, 8, 9 | 1, 3 |
| 3 | None | 4, 8, 9 | 1, 2 |
| 4 | 1, 3 | 5 | 6, 7 |
| 5 | 4 | 10 | 8, 9 |
| 6 | 2 | 10 | 4, 7 |
| 7 | 1 | 10 | 4, 6 |
| 8 | 2, 3 | 10 | 5, 9 |
| 9 | 2, 3 | 10 | 5, 8 |
| 10 | All | None | None (final) |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Agents |
|------|-------|-------------------|
| 1 | 1, 2, 3 | 3× parallel `task(category="quick", ...)` |
| 2 | 4, 6, 7 | 3× parallel — Task 4 is `unspecified-high`, Tasks 6+7 are `quick` |
| 3 | 5, 8, 9 | 3× parallel — all `unspecified-high` |
| 4 | 10 | 1× `task(category="quick", ...)` |

---

## TODOs

- [ ] 1. Build HTML-aware paragraph splitter module

  **What to do**:
  - Create `src/infra/extraction/paragraph-splitter.ts`
  - Create `src/infra/extraction/paragraph-splitter.test.ts` (TDD — tests first)
  - Implement a pure function: takes a DOM element (or document), returns `string[]` of paragraph texts
  - Use `querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6, td, figcaption, pre, details > summary')` on the target element
  - If extraction plan's `contentSelector` is available, scope to that element first
  - If extraction plan's `stripSelectors` are available, clone the element and remove stripped elements before splitting
  - Filter: skip paragraphs shorter than `MIN_PARAGRAPH_LENGTH` (50 chars)
  - Truncate: cap individual paragraphs at `MAX_PARAGRAPH_LENGTH` (1500 chars)
  - Cap: return at most `MAX_PARAGRAPHS` (15) paragraphs, sorted by length descending (prefer substantial content)
  - Fallback: if DOM query yields 0 paragraphs, split `textContent` on double-newline `\n\n`
  - Export named constants: `MAX_PARAGRAPHS`, `MIN_PARAGRAPH_LENGTH`, `MAX_PARAGRAPH_LENGTH`
  - Interface pattern — follow the deps injection style from `page-topic-extractor.ts:3-7`:
    ```typescript
    export interface ParagraphSplitterDeps {
      getContentElement: () => HTMLElement | null;
      getStripSelectors: () => string[];
    }
    export function splitIntoParagraphs(deps: ParagraphSplitterDeps): string[]
    ```

  **Must NOT do**:
  - Do NOT build a full HTML parser — use DOM traversal only
  - Do NOT add any embedding logic here — this module is purely text splitting
  - Do NOT include stopword filtering — paragraphs go to the embedder as-is

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single-file module with clear spec, no complex dependencies
  - **Skills**: []
    - No special skills needed — pure TypeScript module

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 2, 3)
  - **Blocks**: Tasks 4, 7
  - **Blocked By**: None (can start immediately)

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/page-topic-extractor.ts:3-7` — Deps injection interface pattern to follow
  - `src/features/predictive-preload/index.ts:253-267` — Current `getTextContent` implementation showing how contentSelector and stripSelectors are used (clone element, remove strips, return textContent)
  - `src/infra/extraction/link-extractor.ts` — Existing extraction utility in the same directory for naming/structure conventions

  **API/Type References**:
  - `src/infra/messaging/contracts.ts:142-150` — `ExtractionPlan` type showing `contentSelector` and `stripSelectors` fields

  **Test References**:
  - `src/features/predictive-preload/page-topic-extractor.test.ts:1-30` — Test structure pattern (describe/it blocks, deps mocking)

  **WHY Each Reference Matters**:
  - `page-topic-extractor.ts:3-7`: Copy this exact pattern for the splitter's deps interface — it's how the codebase does DOM dependency injection
  - `index.ts:253-267`: This is the exact content extraction logic that currently feeds page-topic-extractor — the new splitter replaces this entire flow
  - `contracts.ts:142-150`: The ExtractionPlan fields are the configuration the splitter must respect

  **Acceptance Criteria**:

  - [ ] Test file created: `src/infra/extraction/paragraph-splitter.test.ts`
  - [ ] `bun test src/infra/extraction/paragraph-splitter.test.ts` → PASS
  - [ ] Tests cover: paragraphs from `<p>` elements, `<li>` items, mixed content, min-length filtering, max-length truncation, max-count cap, double-newline fallback, empty input, strip selectors
  - [ ] Constants exported: `MAX_PARAGRAPHS === 15`, `MIN_PARAGRAPH_LENGTH === 50`, `MAX_PARAGRAPH_LENGTH === 1500`

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Paragraph splitter extracts from HTML structure
    Tool: Bash (bun test)
    Preconditions: Module and test file created
    Steps:
      1. Run: bun test src/infra/extraction/paragraph-splitter.test.ts
      2. Assert: exit code 0
      3. Assert: output contains "pass" for all test cases
      4. Assert: output shows 0 failures
    Expected Result: All paragraph splitter tests pass
    Evidence: Terminal output captured

  Scenario: Verify constants are exported correctly
    Tool: Bash (grep)
    Preconditions: Module created
    Steps:
      1. grep -n "MAX_PARAGRAPHS\|MIN_PARAGRAPH_LENGTH\|MAX_PARAGRAPH_LENGTH" src/infra/extraction/paragraph-splitter.ts
      2. Assert: MAX_PARAGRAPHS = 15
      3. Assert: MIN_PARAGRAPH_LENGTH = 50
      4. Assert: MAX_PARAGRAPH_LENGTH = 1500
    Expected Result: All three constants present with correct values
    Evidence: grep output captured
  ```

  **Commit**: YES (groups with Tasks 2, 3 as Wave 1)
  - Message: `feat(infra): add HTML-aware paragraph splitter for RAG migration`
  - Files: `src/infra/extraction/paragraph-splitter.ts`, `src/infra/extraction/paragraph-splitter.test.ts`
  - Pre-commit: `bun test src/infra/extraction/paragraph-splitter.test.ts`

---

- [ ] 2. Fix `scoreTopics` normalization: sum → average

  **What to do**:
  - Modify `src/entrypoints/offscreen/main.ts:55-63`
  - Change the `scoreTopics` function from summing to averaging:
    ```typescript
    // BEFORE (broken with variable-count inputs):
    return total;
    // AFTER:
    return total / embeddings.length;
    ```
  - Update the mock in `src/entrypoints/background/handlers.test.ts:104` to reflect averaging behavior
  - Add a dedicated test verifying `scoreTopics` returns values in [-1, +1] range regardless of whether 1, 5, or 20 input strings are passed
  - This is a **CRITICAL prerequisite** — all downstream consumers expect `scoreTopics` output in [-1, +1]:
    - `AttentionScoreTracker`: `(raw + 1) / 2 * 100` → expects [-1, +1]
    - `CandidateGenerator`: `(rawScore + 1) / 2` → threshold 0.35 expects [-1, +1]
    - `RecommendationScorer`: `(rawScore + 1) / 2` → 50% weight expects [-1, +1]
    - `predictor.ts`: `Math.max(-1, Math.min(1, raw))` — clamps but still expects approximate range

  **Must NOT do**:
  - Do NOT change any downstream normalization formulas — the fix is here in `scoreTopics`
  - Do NOT change the `vectorStore.score()` implementation
  - Do NOT modify the `scoreTopics` function signature or messaging contract

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single-line logic change + test update, very small scope
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 3)
  - **Blocks**: Tasks 6, 8, 9
  - **Blocked By**: None (can start immediately)

  **References**:

  **Pattern References**:
  - `src/entrypoints/offscreen/main.ts:55-63` — The exact function to modify (currently sums `vectorStore.score()` results)

  **API/Type References**:
  - `src/infra/vector-store/vector-store.ts:167-179` — `vectorStore.score()` returns weighted average of top-3 cosine similarities (the individual score per embedding)
  - `src/infra/recommendation/scorer.ts:57-58` — Downstream consumer: `(rawScore + 1) / 2` normalization expects [-1, +1]
  - `src/infra/recommendation/candidate-gen.ts:93-94` — Downstream consumer: `(rawScore + 1) / 2` normalization expects [-1, +1]
  - `src/features/content-filter/attention-score.ts:27` — Downstream consumer: `(raw + 1) / 2 * 100` expects [-1, +1]

  **Test References**:
  - `src/entrypoints/background/handlers.test.ts:104` — Current mock: `mock(async (topics: string[]) => topics.length * 0.5)` — this scales with input count (broken pattern)
  - `src/entrypoints/background/handlers.test.ts:476-479` — Existing test for scoreTopics handler

  **WHY Each Reference Matters**:
  - `main.ts:55-63`: This is THE function to change — the sum vs average bug lives here
  - `vector-store.ts:167-179`: Understanding that `score()` already returns a bounded value helps confirm averaging is correct
  - `handlers.test.ts:104`: The mock itself demonstrates the bug — it multiplies by input count

  **Acceptance Criteria**:

  - [ ] `scoreTopics` returns average, not sum
  - [ ] Test: `scoreTopics(["a"])` and `scoreTopics(["a","b","c","d","e"])` return values in [-1, +1]
  - [ ] `bun test src/entrypoints/background/handlers.test.ts` → PASS
  - [ ] Existing tests still pass after mock update

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: scoreTopics returns bounded values regardless of input count
    Tool: Bash (bun test)
    Preconditions: Fix applied to offscreen/main.ts
    Steps:
      1. Run: bun test src/entrypoints/background/handlers.test.ts
      2. Assert: exit code 0
      3. Assert: scoreTopics normalization test passes
      4. Assert: 0 failures
    Expected Result: All handler tests pass including new normalization test
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with Tasks 1, 3 as Wave 1)
  - Message: `fix(infra): normalize scoreTopics to average instead of sum`
  - Files: `src/entrypoints/offscreen/main.ts`, `src/entrypoints/background/handlers.test.ts`
  - Pre-commit: `bun test src/entrypoints/background/handlers.test.ts`

---

- [ ] 3. Extract embedding clustering utility to shared infra

  **What to do**:
  - Create `src/infra/vector-store/embedding-cluster.ts`
  - Create `src/infra/vector-store/embedding-cluster.test.ts` (TDD)
  - Extract the greedy clustering algorithm from `page-topic-extractor.ts:125-152` into a reusable utility
  - Function signature:
    ```typescript
    export interface ClusterResult<T> {
      representative: T;
      members: T[];
      embedding: number[];
    }
    export function clusterByEmbedding<T>(
      items: T[],
      embeddings: number[][],
      threshold: number,
    ): ClusterResult<T>[]
    ```
  - Uses `denseCosineSimilarity` from `vector-store.ts` (already shared)
  - This will be used by: Task 4 (page-topic-extractor), Task 8 (feed-assembly), Task 9 (temporal-patterns)

  **Must NOT do**:
  - Do NOT duplicate `denseCosineSimilarity` — import from `vector-store.ts`
  - Do NOT add domain-specific logic — keep generic

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Extract existing code into shared utility, small scope
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 2)
  - **Blocks**: Tasks 4, 8, 9
  - **Blocked By**: None (can start immediately)

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/page-topic-extractor.ts:125-152` — The exact clustering code to extract (greedy cosine similarity clustering)
  - `src/infra/vector-store/vector-store.ts:47-51` — `denseCosineSimilarity` function to import

  **Test References**:
  - `src/features/predictive-preload/page-topic-extractor.test.ts:287-413` — Existing clustering tests (`describe('extractTopicClusters')`) — adapt these for the extracted utility

  **WHY Each Reference Matters**:
  - `page-topic-extractor.ts:125-152`: This is the exact algorithm to extract — copy it, generalize the type parameter
  - `page-topic-extractor.test.ts:287-413`: These tests validate the clustering behavior — adapt to test the standalone utility

  **Acceptance Criteria**:

  - [ ] Test file created: `src/infra/vector-store/embedding-cluster.test.ts`
  - [ ] `bun test src/infra/vector-store/embedding-cluster.test.ts` → PASS
  - [ ] Tests cover: empty input, single item, items above threshold cluster together, items below threshold stay separate, cluster sorting by member count
  - [ ] Function is generic (works with any `T`, not just strings)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Embedding clustering utility works correctly
    Tool: Bash (bun test)
    Preconditions: Module and test file created
    Steps:
      1. Run: bun test src/infra/vector-store/embedding-cluster.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All clustering tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with Tasks 1, 2 as Wave 1)
  - Message: `refactor(infra): extract embedding clustering utility from page-topic-extractor`
  - Files: `src/infra/vector-store/embedding-cluster.ts`, `src/infra/vector-store/embedding-cluster.test.ts`
  - Pre-commit: `bun test src/infra/vector-store/embedding-cluster.test.ts`

---

- [ ] 4. Rewrite page-topic-extractor with paragraph RAG

  **What to do**:
  - Rewrite `src/features/predictive-preload/page-topic-extractor.ts`
  - Rewrite `src/features/predictive-preload/page-topic-extractor.test.ts` (TDD — new tests first)
  - **DELETE** all keyword extraction code:
    - `STOPWORDS` set (lines 29-45)
    - `MAX_INPUT_LENGTH`, `MAX_CANDIDATES`, `MIN_TOKEN_LENGTH` constants
    - `extractCandidates()` function body (unigram/bigram/consensus scoring, lines 50-114)
    - `clusterCandidates()` private function (lines 125-152) — now in shared utility
  - **NEW** implementation:
    - Import `splitIntoParagraphs` from Task 1's paragraph splitter
    - Import `clusterByEmbedding` from Task 3's shared utility
    - New deps interface:
      ```typescript
      export interface ParagraphTopicExtractorDeps {
        getContentElement: () => HTMLElement | null;
        getStripSelectors: () => string[];
        embed: (texts: string[]) => Promise<number[][]>;
      }
      ```
    - `extractParagraphs()`: calls `splitIntoParagraphs()` → returns `string[]`
    - `embedParagraphs()`: calls `extractParagraphs()` → `embed(paragraphs)` → returns `Array<{ text: string; embedding: number[] }>`
    - `extractParagraphClusters()`: calls `embedParagraphs()` → `clusterByEmbedding(...)` → returns `Array<{ label: string; embedding: number[] }>`
  - Keep the **factory function pattern** (`createParagraphTopicExtractor`)
  - Maintain backward-compatible exports for gradual migration of consumers

  **Must NOT do**:
  - Do NOT keep any keyword extraction code as fallback
  - Do NOT keep the old STOPWORDS set
  - Do NOT change the embed deps signature — still `(texts: string[]) => Promise<number[][]>`

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Major rewrite of core module with interface changes and full test rewrite
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 6, 7)
  - **Blocks**: Task 5
  - **Blocked By**: Tasks 1, 3

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/page-topic-extractor.ts` — ENTIRE FILE — the module being rewritten (understand current interface contract)
  - `src/infra/extraction/paragraph-splitter.ts` — New paragraph splitter from Task 1 (import and use)
  - `src/infra/vector-store/embedding-cluster.ts` — New clustering utility from Task 3 (import and use)

  **Test References**:
  - `src/features/predictive-preload/page-topic-extractor.test.ts` — ENTIRE FILE — understand current test coverage, rewrite with paragraph-based test data

  **External References**:
  - `all-MiniLM-L6-v2` model: 384-dim embeddings, 512 token input limit — paragraph length is capped by Task 1 to stay within model limits

  **WHY Each Reference Matters**:
  - `page-topic-extractor.ts`: Must understand the full current interface to maintain backward compatibility for consumers
  - `page-topic-extractor.test.ts`: All 40+ test cases need rewriting — understand what behaviors to preserve vs what changes
  - `paragraph-splitter.ts`: The new dependency — call `splitIntoParagraphs` as the first step
  - `embedding-cluster.ts`: The new dependency — replace inline clustering with shared utility

  **Acceptance Criteria**:

  - [ ] No `STOPWORDS` set in the file
  - [ ] No unigram/bigram/frequency/consensus code in the file
  - [ ] `extractParagraphs()` returns paragraph strings from DOM
  - [ ] `embedParagraphs()` returns `{text, embedding}[]` for each paragraph
  - [ ] `bun test src/features/predictive-preload/page-topic-extractor.test.ts` → PASS
  - [ ] Tests cover: empty page, page with paragraphs, embedding integration, cluster behavior

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Rewritten page-topic-extractor passes all new tests
    Tool: Bash (bun test)
    Preconditions: Tasks 1 and 3 complete
    Steps:
      1. Run: bun test src/features/predictive-preload/page-topic-extractor.test.ts
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All paragraph-based topic extractor tests pass
    Evidence: Terminal output captured

  Scenario: No keyword extraction code remains
    Tool: Bash (grep)
    Preconditions: Rewrite complete
    Steps:
      1. grep -n "unigramFreq\|bigramFreq\|consensusBoost\|STOPWORDS\|MIN_TOKEN_LENGTH" src/features/predictive-preload/page-topic-extractor.ts
      2. Assert: 0 matches (exit code 1)
    Expected Result: All keyword extraction code removed
    Evidence: grep output shows no matches
  ```

  **Commit**: YES
  - Message: `refactor(predictive-preload): replace keyword extraction with paragraph-level RAG`
  - Files: `src/features/predictive-preload/page-topic-extractor.ts`, `src/features/predictive-preload/page-topic-extractor.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/page-topic-extractor.test.ts`

---

- [ ] 5. Update predictive-preload wiring to use paragraph module

  **What to do**:
  - Modify `src/features/predictive-preload/index.ts`
  - Update `src/features/predictive-preload/predictive-preload.test.ts` (TDD)
  - Update `getPageTopics()` → now returns paragraph texts from `extractParagraphs()` (no embedding needed for the string array)
  - Update `topicExtractor` initialization:
    - Change `getTextContent` dep → `getContentElement` dep that returns the DOM element (not its textContent)
    - Wire `getStripSelectors` to `activePlan?.stripSelectors ?? []`
  - Update engagement signal in `onNavigate`:
    - Change `topics: topicExtractor?.extractCandidates().slice(0, 5) ?? []` → `topics: topicExtractor?.extractParagraphs().slice(0, 5) ?? []`
  - **ELIMINATE LLM call** in `contentTracker` initialization:
    - Current: `extractTopics: async (text) => { sendMessage('requestCompletion', ...) }` — uses LLM to extract 3-5 topic tags
    - New: `extractTopics: async (text) => [text]` — the content item's text IS the paragraph, pass it directly
    - This removes 1 LLM call per content item engagement
  - Update `PredictionContext.pageTopics` usage — the predictor interface still takes `pageTopics: string[]`, now containing paragraphs instead of keywords

  **Must NOT do**:
  - Do NOT change `predictor.ts` logic — it scores link text via `scoreText`, not page topics
  - Do NOT change the bubble UI (`up-next-bubble.ts`)
  - Do NOT change the pre-summarizer
  - Do NOT add new LLM calls

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Wiring changes across multiple deps with LLM call elimination
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 8, 9)
  - **Blocks**: Task 10
  - **Blocked By**: Task 4

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/index.ts:44-49` — Current `getPageTopics()` implementation to rewrite
  - `src/features/predictive-preload/index.ts:196-202` — Current `onNavigate` handler with engagement signal to update
  - `src/features/predictive-preload/index.ts:253-273` — Current `topicExtractor` initialization with deps wiring to update
  - `src/features/predictive-preload/index.ts:277-292` — Current `contentTracker` initialization with the LLM call to eliminate

  **API/Type References**:
  - `src/features/predictive-preload/predictor.ts:7-12` — `PredictionContext` interface (pageTopics field)
  - `src/infra/engagement/content-item-tracker.ts:9-14` — `ContentItemTrackerDeps` interface (extractTopics callback)

  **Test References**:
  - `src/features/predictive-preload/predictive-preload.test.ts:40,161` — Test data with `pageTopics: ['productivity', 'ai']` → update to paragraph strings

  **WHY Each Reference Matters**:
  - `index.ts:277-292`: This is where the LLM call lives that gets eliminated — the biggest win in this task
  - `index.ts:253-273`: The topicExtractor deps change from `getTextContent` to `getContentElement` — core wiring change
  - `content-item-tracker.ts:9-14`: Understanding the `extractTopics` callback contract confirms we can simplify to `async (text) => [text]`

  **Acceptance Criteria**:

  - [ ] `getPageTopics()` returns paragraph strings, not keywords
  - [ ] No LLM `requestCompletion` call for topic extraction in contentTracker
  - [ ] Engagement signals carry paragraph text in `topics` field
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → PASS
  - [ ] `bun test src/features/predictive-preload/page-topic-extractor.test.ts` → PASS (still)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Predictive preload tests pass with paragraph wiring
    Tool: Bash (bun test)
    Preconditions: Task 4 complete
    Steps:
      1. Run: bun test src/features/predictive-preload/
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All predictive-preload tests pass
    Evidence: Terminal output captured

  Scenario: LLM topic extraction call eliminated
    Tool: Bash (grep)
    Preconditions: Wiring updated
    Steps:
      1. grep -n "Extract 3-5 semantic topic tags" src/features/predictive-preload/index.ts
      2. Assert: 0 matches (exit code 1)
    Expected Result: LLM topic extraction prompt no longer in file
    Evidence: grep output shows no matches
  ```

  **Commit**: YES
  - Message: `refactor(predictive-preload): wire paragraph RAG, eliminate LLM topic extraction`
  - Files: `src/features/predictive-preload/index.ts`, `src/features/predictive-preload/predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/`

---

- [ ] 6. Migrate content-filter: eliminate extractTopicsFromText

  **What to do**:
  - Modify `src/features/content-filter/index.ts`
  - Update `src/features/content-filter/content-filter.test.ts` and `src/features/content-filter/mount.test.ts` (TDD)
  - **DELETE** from `index.ts`:
    - `STOPWORDS` set (lines 46-63, 16 words)
    - `tokenize()` function (lines 86-92)
    - `extractTopicsFromText()` function (lines 94-104)
  - **REPLACE** section scoring in `processSection()` (line 297-316):
    - Current: `extractTopicsFromText(element.textContent)` → keyword array → `scoreTopics(keywords)`
    - New: Pass section text directly → `scoreTopics([sectionText.slice(0, MAX_PARAGRAPH_LENGTH)])` → score
    - The section's own text IS the paragraph — no splitting needed since sections are already section-sized DOM elements
  - Update `initialize()` (line 377-381):
    - Current: `getPageTopics: () => extractTopicsFromText(document.body?.textContent ?? '')`
    - New: `getPageTopics: () => [document.body?.textContent?.slice(0, 1500) ?? '']` — pass body text as single paragraph
  - The `sectionTopic` variable (used for dim/highlight labels) can use a truncated version of the section text

  **Must NOT do**:
  - Do NOT change `AttentionScoreTracker`, `SectionDimmer`, `Highlighter`, or `DistractionDetector` — they work with scores, not topics
  - Do NOT change the section selection logic (`SECTION_SELECTOR`)
  - Do NOT add paragraph splitting for individual sections — they're already section-sized

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Delete duplicated code, replace with simpler direct call
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 4, 7)
  - **Blocks**: Task 10
  - **Blocked By**: Task 2

  **References**:

  **Pattern References**:
  - `src/features/content-filter/index.ts:46-104` — The STOPWORDS + tokenize + extractTopicsFromText code to DELETE
  - `src/features/content-filter/index.ts:297-316` — `processSection()` — the function to modify (how section topics are extracted and scored)
  - `src/features/content-filter/index.ts:377-381` — `initialize()` — tracker setup with `getPageTopics` to update

  **API/Type References**:
  - `src/features/content-filter/attention-score.ts:1-4` — `AttentionScoreDeps` interface — `scoreTopics` takes `string[]`, `getPageTopics` returns `string[]` — both now receive paragraphs
  - `src/infra/extraction/paragraph-splitter.ts` — Reference for `MAX_PARAGRAPH_LENGTH` constant (1500 chars)

  **Test References**:
  - `src/features/content-filter/content-filter.test.ts` — Existing tests to update (topic data → paragraph data)
  - `src/features/content-filter/mount.test.ts` — Mount/unmount tests

  **WHY Each Reference Matters**:
  - `index.ts:46-104`: This is the exact duplicated code to delete — 58 lines of unnecessary NLP preprocessing
  - `index.ts:297-316`: This is where the deleted code was called — needs the replacement
  - `attention-score.ts:1-4`: Confirms the downstream interface accepts `string[]` — no signature change needed

  **Acceptance Criteria**:

  - [ ] No `STOPWORDS` set in content-filter/index.ts
  - [ ] No `tokenize` function in content-filter/index.ts
  - [ ] No `extractTopicsFromText` function in content-filter/index.ts
  - [ ] Section text passed directly to `scoreTopics` as paragraph
  - [ ] `bun test src/features/content-filter/` → PASS (all test files)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Content filter tests pass after migration
    Tool: Bash (bun test)
    Preconditions: Task 2 complete, code changes applied
    Steps:
      1. Run: bun test src/features/content-filter/
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All content-filter tests pass
    Evidence: Terminal output captured

  Scenario: Duplicated code fully removed
    Tool: Bash (grep)
    Preconditions: Changes applied
    Steps:
      1. grep -n "extractTopicsFromText\|STOPWORDS\|function tokenize" src/features/content-filter/index.ts
      2. Assert: 0 matches
    Expected Result: No keyword extraction code remains
    Evidence: grep output shows no matches
  ```

  **Commit**: YES
  - Message: `refactor(content-filter): replace keyword extraction with direct paragraph scoring`
  - Files: `src/features/content-filter/index.ts`, `src/features/content-filter/content-filter.test.ts`, `src/features/content-filter/mount.test.ts`
  - Pre-commit: `bun test src/features/content-filter/`

---

- [ ] 7. Migrate intent-labeling: eliminate extractTopicsFromText

  **What to do**:
  - Modify `src/features/intent-labeling/index.ts`
  - Update `src/features/intent-labeling/intent-labeling.test.ts` and `src/features/intent-labeling/mount.test.ts` (TDD)
  - **DELETE** from `index.ts`:
    - `STOPWORDS` set (lines 14-31)
    - `extractTopicsFromText()` function (lines 62-78)
  - **REPLACE** `generateReasons()` context (lines 80-124):
    - Current: `cachedTopics = extractTopicsFromText(document.body?.textContent ?? '')` → 8 keyword strings → LLM prompt context
    - New: Import `splitIntoParagraphs` from Task 1 → `cachedParagraphs = splitIntoParagraphs(deps)` → paragraph strings → LLM prompt context
    - Update the LLM prompt in `generateReasons()` to use paragraph context:
      - Current: `"Generate a brief relevance reason for each link relative to: ${cachedTopics.join(', ')}"`
      - New: `"Generate a brief relevance reason for each link relative to the following page content:\n${cachedParagraphs.slice(0, 3).join('\n\n')}"`
    - Cap to 3 paragraphs in the prompt to keep token usage reasonable
  - Rename `cachedTopics` → `cachedParagraphs` for clarity

  **Must NOT do**:
  - Do NOT change the `scoreLinks` function in `scoring.ts` — it uses `scoreText` (link text scoring), not page topics
  - Do NOT change `badge-logic.ts` or `page-detector.ts`
  - Do NOT change the `ScoringDeps` interface

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Delete duplicated code, update LLM prompt context
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 4, 6)
  - **Blocks**: Task 10
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/features/intent-labeling/index.ts:14-31` — STOPWORDS set to DELETE
  - `src/features/intent-labeling/index.ts:62-78` — `extractTopicsFromText` function to DELETE
  - `src/features/intent-labeling/index.ts:80-124` — `generateReasons()` function — the LLM prompt that uses page topics as context
  - `src/infra/extraction/paragraph-splitter.ts` — Paragraph splitter to import (from Task 1)

  **Test References**:
  - `src/features/intent-labeling/intent-labeling.test.ts` — Existing tests to update
  - `src/features/intent-labeling/mount.test.ts` — Mount/unmount tests

  **WHY Each Reference Matters**:
  - `index.ts:80-124`: The `generateReasons` LLM prompt changes — paragraph context instead of keyword list. This directly affects the quality of badge tooltip text.
  - `paragraph-splitter.ts`: The new module mount needs DOM access for paragraph splitting — wire the deps correctly

  **Acceptance Criteria**:

  - [ ] No `STOPWORDS` set in intent-labeling/index.ts
  - [ ] No `extractTopicsFromText` function in intent-labeling/index.ts
  - [ ] `generateReasons()` uses paragraph context in LLM prompt
  - [ ] `bun test src/features/intent-labeling/` → PASS (all test files)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Intent labeling tests pass after migration
    Tool: Bash (bun test)
    Preconditions: Task 1 complete, code changes applied
    Steps:
      1. Run: bun test src/features/intent-labeling/
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All intent-labeling tests pass
    Evidence: Terminal output captured

  Scenario: Duplicated code fully removed
    Tool: Bash (grep)
    Preconditions: Changes applied
    Steps:
      1. grep -n "extractTopicsFromText\|STOPWORDS" src/features/intent-labeling/index.ts
      2. Assert: 0 matches
    Expected Result: No keyword extraction code remains
    Evidence: grep output shows no matches
  ```

  **Commit**: YES
  - Message: `refactor(intent-labeling): replace keyword extraction with paragraph context`
  - Files: `src/features/intent-labeling/index.ts`, `src/features/intent-labeling/intent-labeling.test.ts`, `src/features/intent-labeling/mount.test.ts`
  - Pre-commit: `bun test src/features/intent-labeling/`

---

- [ ] 8. Migrate feed-assembly: embedding-based exploratory detection

  **What to do**:
  - Modify `src/features/discovery-feed/feed-assembly.ts`
  - Update `src/features/discovery-feed/discovery-feed.test.ts` (TDD)
  - **Problem**: Current `isExploratory()` uses `topicFrequency.get(topic) === 1` — exact string matching. With paragraph topics, every paragraph is unique → ALL items classify as exploratory → ratio breaks.
  - **Solution**: Replace string frequency with embedding similarity clustering:
    - Add `embedTexts` dependency to the assembly function:
      ```typescript
      export interface AssemblyDeps {
        embedTexts: (texts: string[]) => Promise<number[][]>;
      }
      ```
    - New `assembleFeed(items, deps, options)` adds deps parameter
    - Collect all unique topic paragraphs across all items
    - Embed them all in one batch: `embedTexts(allTopics)`
    - Use `clusterByEmbedding` (from Task 3) to group semantically similar topics
    - Items whose topics ALL fall in large clusters → "core" items
    - Items with at least one topic in a small/unique cluster → "exploratory" items
    - Cluster threshold: `EXPLORATORY_SIMILARITY_THRESHOLD = 0.7`
  - Update `buildTopicFrequency` → `buildTopicClusters` (embedding-based)
  - Update `isExploratory` → checks cluster membership instead of string frequency

  **Must NOT do**:
  - Do NOT change `feed-loader.ts`, `feed-signals.ts`, or `micro-insight-card.ts`
  - Do NOT change the `FeedItem` interface
  - Do NOT change the assembly options or page size logic

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Algorithmic redesign — replacing string frequency with embedding clustering
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 5, 9)
  - **Blocks**: Task 10
  - **Blocked By**: Tasks 2, 3

  **References**:

  **Pattern References**:
  - `src/features/discovery-feed/feed-assembly.ts:19-31` — `buildTopicFrequency()` + `isExploratory()` — the exact functions to replace
  - `src/features/discovery-feed/feed-assembly.ts:100-152` — `assembleFeed()` main function — needs deps parameter added
  - `src/infra/vector-store/embedding-cluster.ts` — Clustering utility from Task 3

  **API/Type References**:
  - `src/features/discovery-feed/feed-loader.ts:1-10` — `FeedItem` interface (unchanged — topics stays `string[]`)
  - `src/infra/messaging/contracts.ts:188` — `embedTexts` messaging contract

  **Test References**:
  - `src/features/discovery-feed/discovery-feed.test.ts:215` — Current test: `item.topics.some((topic: string) => topic.startsWith('novel-topic-'))` — exact string matching in test assertions needs rewrite

  **WHY Each Reference Matters**:
  - `feed-assembly.ts:19-31`: This is the exact code that breaks — understanding the current string-frequency algorithm informs the replacement design
  - `embedding-cluster.ts`: The shared clustering utility provides the core algorithm for the replacement
  - `discovery-feed.test.ts:215`: Existing test assertions assume keyword-style topics — must be rewritten with paragraph data and embedding-based assertions

  **Acceptance Criteria**:

  - [ ] No exact string frequency counting in `feed-assembly.ts`
  - [ ] `isExploratory` uses embedding similarity, not string equality
  - [ ] Exploratory ratio approximately 30% when items have paragraph topics (not 100%)
  - [ ] `bun test src/features/discovery-feed/` → PASS (all test files)

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Feed assembly tests pass with embedding-based exploration
    Tool: Bash (bun test)
    Preconditions: Tasks 2 and 3 complete
    Steps:
      1. Run: bun test src/features/discovery-feed/
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All discovery-feed tests pass
    Evidence: Terminal output captured

  Scenario: Exploratory ratio is reasonable with paragraph topics
    Tool: Bash (bun test)
    Preconditions: Test includes paragraph-style topic data
    Steps:
      1. Run specific test: bun test src/features/discovery-feed/discovery-feed.test.ts -t "exploratory"
      2. Assert: exploratory items are ~30% of feed (not 100%)
    Expected Result: Feed diversity algorithm works with paragraph topics
    Evidence: Test output captured
  ```

  **Commit**: YES
  - Message: `refactor(discovery-feed): replace string frequency with embedding-based exploratory detection`
  - Files: `src/features/discovery-feed/feed-assembly.ts`, `src/features/discovery-feed/discovery-feed.test.ts`
  - Pre-commit: `bun test src/features/discovery-feed/`

---

- [ ] 9. Migrate temporal-routines + background domain matching

  **What to do**:
  - Modify `src/infra/recommendation/temporal-patterns.ts`
  - Modify `src/entrypoints/background/index.ts` (lines 191-248)
  - Update `src/features/temporal-routines/temporal-routines.test.ts` and `src/features/temporal-routines/background-wiring.test.ts` (TDD)
  
  **Part A — Temporal pattern topic aggregation** (`temporal-patterns.ts:80-90`):
  - **Problem**: `topicCounts.set(topic, count+1)` uses exact string matching. Paragraphs from different pages never match → aggregation produces random results.
  - **Solution**: Add `embedTexts` dependency to the detector:
    ```typescript
    export interface TemporalPatternDetectorDeps {
      embedTexts: (texts: string[]) => Promise<number[][]>;
    }
    ```
  - In `extractPatterns()`:
    - Collect all unique topic paragraphs across events in a time slot
    - Embed them all: `embedTexts(allTopics)`
    - Use `clusterByEmbedding` to group semantically similar topics
    - Each cluster's representative becomes the slot's topic
    - Cluster size replaces string frequency for confidence weighting

  **Part B — Background domain matching** (`background/index.ts`):
  - **Problem 1** (line 195): `item.topics.some((topic) => normalizedTopics.has(topic))` — exact Set membership for `getUrlsForTopics`
  - **Problem 2** (line 242): `entry.topics.some((topic) => pattern.topics.includes(topic))` — exact string inclusion for domain lookup
  - **Solution**: Replace both with embedding-based similarity:
    - Embed pattern topics and item/entry topics
    - Use `denseCosineSimilarity` with a threshold (e.g., 0.6) instead of exact string matching
    - Add `embedTexts` dependency to the `WorkspacePreparer` deps or pass pre-computed embeddings

  **Must NOT do**:
  - Do NOT change the `TemporalPattern` interface shape (timeSlot, days, topics, confidence)
  - Do NOT change `concierge.ts` or `workspace-preparer.ts` core logic
  - Do NOT change the alarm scheduler interval (30 minutes)
  - Do NOT change `BrowsingEvent` interface

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Algorithmic change across 2 files + background wiring, embedding-based matching replacement
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 3 (with Tasks 5, 8)
  - **Blocks**: Task 10
  - **Blocked By**: Tasks 2, 3

  **References**:

  **Pattern References**:
  - `src/infra/recommendation/temporal-patterns.ts:58-101` — `extractPatterns()` — the topic aggregation code to replace
  - `src/entrypoints/background/index.ts:191-197` — `getUrlsForTopics` with exact string matching to replace
  - `src/entrypoints/background/index.ts:240-248` — Domain lookup with exact string matching to replace
  - `src/infra/vector-store/embedding-cluster.ts` — Clustering utility from Task 3
  - `src/infra/vector-store/vector-store.ts:47-51` — `denseCosineSimilarity` for similarity checks

  **API/Type References**:
  - `src/infra/recommendation/temporal-patterns.ts:1-12` — `BrowsingEvent` and `TemporalPattern` interfaces (unchanged)
  - `src/infra/messaging/contracts.ts:188` — `embedTexts` contract

  **Test References**:
  - `src/features/temporal-routines/temporal-routines.test.ts` — Pattern detection tests → update with paragraph-style topics
  - `src/features/temporal-routines/background-wiring.test.ts` — Background wiring tests

  **WHY Each Reference Matters**:
  - `temporal-patterns.ts:58-101`: The entire `extractPatterns` private method needs the topic counting replaced — this is the core algorithmic change
  - `background/index.ts:191-197,240-248`: Two exact-string-match call sites that silently break with paragraphs — must both be migrated
  - `embedding-cluster.ts`: Provides the clustering algorithm for topic aggregation

  **Acceptance Criteria**:

  - [ ] No exact string matching (`.includes()`, `.has()`) on topic strings in temporal-patterns or background domain matching
  - [ ] Temporal pattern detection groups events by time slot even when topics are paragraph strings
  - [ ] Domain matching uses embedding similarity with threshold
  - [ ] `bun test src/features/temporal-routines/` → PASS
  - [ ] `bun test src/entrypoints/background/handlers.test.ts` → PASS

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Temporal routines tests pass with paragraph topics
    Tool: Bash (bun test)
    Preconditions: Tasks 2 and 3 complete
    Steps:
      1. Run: bun test src/features/temporal-routines/
      2. Assert: exit code 0
      3. Assert: 0 failures
    Expected Result: All temporal-routines tests pass
    Evidence: Terminal output captured

  Scenario: No exact string matching on topics in background wiring
    Tool: Bash (grep)
    Preconditions: Changes applied
    Steps:
      1. grep -n "topics.includes\|normalizedTopics.has" src/entrypoints/background/index.ts
      2. Assert: 0 matches
    Expected Result: All exact string matching replaced with embedding similarity
    Evidence: grep output shows no matches
  ```

  **Commit**: YES
  - Message: `refactor(temporal-routines): replace string matching with embedding similarity for topic aggregation`
  - Files: `src/infra/recommendation/temporal-patterns.ts`, `src/entrypoints/background/index.ts`, `src/features/temporal-routines/temporal-routines.test.ts`, `src/features/temporal-routines/background-wiring.test.ts`
  - Pre-commit: `bun test src/features/temporal-routines/ && bun test src/entrypoints/background/handlers.test.ts`

---

- [ ] 10. Full regression test pass

  **What to do**:
  - Run the complete test suite across all modified files and their dependents
  - Verify zero regressions from the migration
  - Run `lsp_find_references` on key symbols to verify no call sites were missed:
    - `extractTopicsFromText` — should have 0 references (fully removed)
    - `extractCandidates` — only in the new module (backward compat) or 0
    - `scoreTopics` — all callers still work with new averaging behavior
  - Run `ast_grep_search` for remaining exact-string-matching patterns on topics:
    - `topics.includes(` — should be 0 in production code
    - `topicFrequency.get(` — should be 0 in production code
  - Verify the final codebase state

  **Must NOT do**:
  - Do NOT skip any test file
  - Do NOT mark failing tests as "expected failures"

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Running existing tests, no new code to write
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 4 (final, sequential)
  - **Blocks**: None (final task)
  - **Blocked By**: All previous tasks

  **References**:

  **All test files to verify**:
  - `src/infra/extraction/paragraph-splitter.test.ts` (new, Task 1)
  - `src/infra/vector-store/embedding-cluster.test.ts` (new, Task 3)
  - `src/entrypoints/background/handlers.test.ts` (modified, Task 2)
  - `src/features/predictive-preload/page-topic-extractor.test.ts` (rewritten, Task 4)
  - `src/features/predictive-preload/predictive-preload.test.ts` (modified, Task 5)
  - `src/features/content-filter/content-filter.test.ts` (modified, Task 6)
  - `src/features/content-filter/mount.test.ts` (modified, Task 6)
  - `src/features/intent-labeling/intent-labeling.test.ts` (modified, Task 7)
  - `src/features/intent-labeling/mount.test.ts` (modified, Task 7)
  - `src/features/discovery-feed/discovery-feed.test.ts` (modified, Task 8)
  - `src/features/discovery-feed/feed-signals.test.ts` (verify unmodified still passes)
  - `src/features/temporal-routines/temporal-routines.test.ts` (modified, Task 9)
  - `src/features/temporal-routines/background-wiring.test.ts` (modified, Task 9)
  - `src/infra/recommendation/engine.test.ts` (verify unmodified still passes)
  - `src/infra/recommendation/preference-batch-processor.test.ts` (verify unmodified still passes)

  **Acceptance Criteria**:

  - [ ] `bun test` (full suite) → PASS with 0 failures
  - [ ] `grep -r "extractTopicsFromText" src/ --include="*.ts" --exclude="*.test.ts"` → 0 matches in production code
  - [ ] `grep -r "topics.includes(" src/entrypoints/ --include="*.ts" --exclude="*.test.ts"` → 0 matches
  - [ ] All 15+ test files pass individually

  **Agent-Executed QA Scenarios**:

  ```
  Scenario: Full test suite passes
    Tool: Bash (bun test)
    Preconditions: All tasks 1-9 complete
    Steps:
      1. Run: bun test
      2. Assert: exit code 0
      3. Assert: output shows 0 failures across all test files
    Expected Result: Complete test suite passes
    Evidence: Full terminal output captured

  Scenario: No keyword extraction code remains in production
    Tool: Bash (grep)
    Preconditions: All tasks complete
    Steps:
      1. grep -rn "extractTopicsFromText\|STOPWORDS" src/features/ --include="*.ts" --exclude="*.test.ts"
      2. Assert: 0 matches
      3. grep -rn "topics.includes\(\|normalizedTopics.has\(" src/entrypoints/background/index.ts
      4. Assert: 0 matches
    Expected Result: All keyword extraction and exact-string-matching code removed from production
    Evidence: grep output shows no matches

  Scenario: scoreTopics returns bounded values
    Tool: Bash (bun test)
    Preconditions: All tasks complete
    Steps:
      1. Run: bun test src/entrypoints/background/handlers.test.ts -t "scoreTopics"
      2. Assert: normalization test passes (output in [-1, +1] range)
    Expected Result: scoreTopics properly normalized regardless of input count
    Evidence: Test output captured
  ```

  **Commit**: YES (final commit after all changes verified)
  - Message: `test: verify full regression pass for paragraph RAG migration`
  - Files: Any remaining test fixes
  - Pre-commit: `bun test`

---

## Commit Strategy

| After Task(s) | Message | Key Files | Verification |
|------------|---------|-------|--------------|
| 1, 2, 3 | `feat(infra): add paragraph splitter, embedding cluster utility, fix scoreTopics normalization` | paragraph-splitter.ts, embedding-cluster.ts, offscreen/main.ts | `bun test src/infra/ && bun test src/entrypoints/background/handlers.test.ts` |
| 4 | `refactor(predictive-preload): replace keyword extraction with paragraph-level RAG` | page-topic-extractor.ts | `bun test src/features/predictive-preload/page-topic-extractor.test.ts` |
| 5 | `refactor(predictive-preload): wire paragraph RAG, eliminate LLM topic extraction` | predictive-preload/index.ts | `bun test src/features/predictive-preload/` |
| 6 | `refactor(content-filter): replace keyword extraction with direct paragraph scoring` | content-filter/index.ts | `bun test src/features/content-filter/` |
| 7 | `refactor(intent-labeling): replace keyword extraction with paragraph context` | intent-labeling/index.ts | `bun test src/features/intent-labeling/` |
| 8 | `refactor(discovery-feed): embedding-based exploratory detection` | feed-assembly.ts | `bun test src/features/discovery-feed/` |
| 9 | `refactor(temporal-routines): embedding similarity for topic aggregation` | temporal-patterns.ts, background/index.ts | `bun test src/features/temporal-routines/` |
| 10 | `test: full regression pass for paragraph RAG migration` | — | `bun test` |

---

## Success Criteria

### Verification Commands
```bash
# Individual feature suites
bun test src/infra/extraction/paragraph-splitter.test.ts     # Task 1
bun test src/infra/vector-store/embedding-cluster.test.ts    # Task 3
bun test src/entrypoints/background/handlers.test.ts         # Task 2
bun test src/features/predictive-preload/                    # Tasks 4, 5
bun test src/features/content-filter/                        # Task 6
bun test src/features/intent-labeling/                       # Task 7
bun test src/features/discovery-feed/                        # Task 8
bun test src/features/temporal-routines/                     # Task 9

# Full regression
bun test                                                      # Task 10 — Expected: 0 failures

# Code removal verification
grep -rn "extractTopicsFromText" src/features/ --include="*.ts" --exclude="*.test.ts"  # Expected: 0 matches
grep -rn "STOPWORDS" src/features/ --include="*.ts" --exclude="*.test.ts"              # Expected: 0 matches
grep -rn "topics.includes(" src/entrypoints/ --include="*.ts" --exclude="*.test.ts"    # Expected: 0 matches
```

### Final Checklist
- [ ] All "Must Have" present — paragraph RAG both sides, score normalization, embedding-based matching
- [ ] All "Must NOT Have" absent — no keyword fallback, no new LLM calls, no interface signature changes
- [ ] All tests pass — `bun test` exits 0
- [ ] 3 duplicated `extractTopicsFromText` implementations eliminated
- [ ] 1 LLM call eliminated (content-item-tracker topic extraction)
- [ ] `scoreTopics` returns [-1, +1] range regardless of input count
- [ ] Discovery feed exploratory ratio ≈ 30% with paragraph topics
- [ ] Temporal pattern detection works with paragraph topics
