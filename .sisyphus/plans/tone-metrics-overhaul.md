# Tone Metrics Overhaul: Quantitative Local Scoring + Remove Intent Labeling LLM Call

## TL;DR

> **Quick Summary**: Replace crude 3-bucket heuristics for formality/sentiment/verbosity with proper quantitative local metrics (continuous 0-1 scores), update the reply generation prompt to use them, and remove the unnecessary LLM call from intent labeling tooltips.
> 
> **Deliverables**:
> - Formality scorer: Heylighen F-score + lexical features via wink-pos-tagger (0-1 continuous)
> - Sentiment scorer: VAD valence-weighted from go_emotions (0-1 continuous)
> - Verbosity scorer: Coleman-Liau Index + Type-Token Ratio (0-1 continuous)
> - Updated Prompt 5 with categorical+descriptor directives mapped from continuous scores
> - Removed Prompt 6 LLM call (intent labeling tooltip reasons)
> 
> **Estimated Effort**: Medium
> **Parallel Execution**: YES — 4 waves
> **Critical Path**: T1 → T5 → T8 → T10

---

## Context

### Original Request
User identified two optimization targets:
1. **Prompt 5** (Auto-Interactions Reply Generation): formality, sentiment, and verbosity are derived from crude heuristics — formality from emotion scores (incorrect conceptually), sentiment from equal-weight sums, verbosity from words/sentence. Replace with proper NLP metrics.
2. **Prompt 6** (Intent Labeling Reason Generation): LLM call generates tooltip text that most users never read. The badge color (vector-similarity based) is sufficient. Remove the LLM call entirely.

### Interview Summary
**Key Discussions**:
- Formality should NOT be derived from emotion scores — neutral emotion ≠ formal style. Use linguistically-grounded POS-tag-based F-score instead.
- Sentiment should weight emotions by intensity — `love` (valence 0.922) counts more than `approval` (valence 0.786). Use NRC VAD Lexicon valence scores.
- Verbosity should measure text complexity, not just sentence length. Use Coleman-Liau Index (character-based, no syllable counting) + Type-Token Ratio.
- LLMs respond better to categorical labels + descriptors than raw continuous scores (arXiv:2505.13448, arXiv:2602.06692). So: compute continuous locally, map to categories for the prompt.

**Research Findings**:
- **wink-pos-tagger**: 160KB, 93.2% accuracy, Penn Treebank tagset (NN/VB/JJ/RB/IN/DT/PRP/UH) — all 8 POS categories needed for F-score
- **NRC VAD Lexicon v2.1** (2025): gold standard for valence scores, used to create 28-entry emotion→valence lookup
- **Coleman-Liau Index**: `0.0588L − 0.296S − 15.8` where L=letters/100words, S=sentences/100words — character-based, zero dependencies
- **Heylighen F-score**: `F = (noun + adj + prep + article − pronoun − verb − adverb − interjection + 100) / 2` — needs few hundred words for reliability; supplemented by lexical features for short text

### Metis Review
**Identified Gaps** (addressed):
- **F-score unreliable on short text** (< 200 words): Addressed via length-adaptive blending — α scales with word count so lexical features dominate for short social media comments, F-score dominates for longer posts.
- **TTR is length-dependent**: Addressed by making TTR secondary (30% weight) behind Coleman-Liau (70% weight) in the composite verbosity score.
- **POS tagger architecture**: Kept in content script (Option A). wink-pos-tagger at 160KB per-tab is acceptable. Avoids async messaging refactor.
- **wink-pos-tagger is CommonJS**: Needs Vite CJS→ESM conversion verification. Task 1 includes a spike test.
- **Normalization ranges**: All metrics normalized to 0-1 with documented formulas and boundary test cases.

---

## Work Objectives

### Core Objective
Replace qualitative 3-bucket tone heuristics with quantitative continuous-score metrics that run entirely locally, and remove the wasteful Prompt 6 LLM call.

### Concrete Deliverables
- `src/infra/tone/formality-scorer.ts` + `.test.ts` — F-score + lexical formality scorer
- `src/infra/tone/vad-constants.ts` + `.test.ts` — VAD valence lookup table + Plutchik intensity weights
- `src/infra/tone/verbosity-scorer.ts` + `.test.ts` — Coleman-Liau + TTR scorer
- Updated `src/infra/tone/types.ts` — ToneProfile with numeric fields
- Updated `src/infra/tone/emotion-mapper.ts` + `.test.ts` — Rewired buildToneProfile
- Updated `src/features/auto-interactions/index.ts` — New prompt with directive mappers
- Updated `src/features/auto-interactions/tone-profiler.ts` — Numeric merge logic
- Updated `src/features/intent-labeling/scoring.ts` + `index.ts` + `badge-logic.ts` — Removed generateReasons LLM call
- Updated tests across all affected files

### Definition of Done
- [ ] `bun test src/infra/tone/` → all pass
- [ ] `bun test src/features/auto-interactions/` → all pass
- [ ] `bun test src/features/intent-labeling/` → all pass
- [ ] No `requestCompletion` calls from intent-labeling feature
- [ ] ToneProfile.formality / .sentiment / .verbosity are numbers (0-1)
- [ ] wink-pos-tagger loads and tags text in bun test environment

### Must Have
- Continuous 0-1 scores for formality, sentiment, verbosity
- Length-adaptive blending for formality (lexical features primary on short text)
- VAD valence-weighted sentiment with Plutchik intensity hierarchy
- Coleman-Liau + TTR composite for verbosity
- Categorical+descriptor directives in Prompt 5 (not raw numbers)
- Complete removal of generateReasons LLM call from intent labeling
- All existing tests updated or replaced (zero broken tests)

### Must NOT Have (Guardrails)
- **No new LLM calls** — all metrics must be computed locally
- **No compromise.js** — use wink-pos-tagger (smaller, better POS granularity)
- **No text-readability npm dependency** — Coleman-Liau is a 3-line formula, implement inline
- **No changes to go_emotions model** — the local classifier stays as-is
- **No changes to tone-worker.ts / tone-classifier.ts** — they are upstream and unchanged
- **No changes to the recommendation engine's tone scoring** (handlers.ts `toneScore`) — it uses EmotionScores directly, not ToneProfile fields
- **No syllable counting** — Coleman-Liau is character-based by design
- **Do NOT expose continuous scores in the LLM prompt** — map to categorical+descriptors

---

## Verification Strategy (MANDATORY)

> **ZERO HUMAN INTERVENTION** — ALL verification is agent-executed. No exceptions.

### Test Decision
- **Infrastructure exists**: YES (bun test, co-located .test.ts files)
- **Automated tests**: TDD — RED (failing test) → GREEN (minimal impl) → REFACTOR
- **Framework**: bun test

### QA Policy
Every task MUST include agent-executed QA scenarios.
Evidence saved to `.sisyphus/evidence/task-{N}-{scenario-slug}.{ext}`.

| Deliverable Type | Verification Tool | Method |
|------------------|-------------------|--------|
| Library/Module | Bash (bun test) | Run tests, compare output |
| Type changes | Bash (tsc --noEmit) | TypeScript compilation check |
| LLM prompt changes | Bash (bun test) | Assert prompt string content |

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Foundation — 4 parallel tasks):
├── Task 1: Add wink-pos-tagger + CJS→ESM spike test [quick]
├── Task 2: Create VAD valence + Plutchik intensity lookup tables [quick]
├── Task 3: Update ToneProfile type to use numbers [quick]
└── Task 4: Remove Prompt 6 LLM call from intent labeling [quick]

Wave 2 (Core metric functions — 5 parallel, depend on Wave 1):
├── Task 5: Implement computeFormality (F-score + lexical + blending) [deep]
├── Task 6: Implement computeValence (VAD weighted sentiment) [unspecified-high]
├── Task 7: Implement computeVerbosity (Coleman-Liau + TTR) [unspecified-high]
├── Task 8: Create tone-to-prompt directive mapper functions [quick]
└── Task 9: Update tone-profiler merge logic for numeric fields [quick]

Wave 3 (Integration — 2 sequential, depend on Wave 2):
├── Task 10: Rewrite buildToneProfile + wire new scorers (depends: T5,T6,T7) [deep]
└── Task 11: Update Prompt 5 in auto-interactions (depends: T8,T10) [unspecified-high]

Wave FINAL (Verification — 4 parallel):
├── Task F1: Plan compliance audit [oracle]
├── Task F2: Code quality review [unspecified-high]
├── Task F3: Full test suite run + type check [unspecified-high]
└── Task F4: Scope fidelity check [deep]

Critical Path: T1 → T5 → T10 → T11 → F1-F4
Parallel Speedup: ~60% faster than sequential
Max Concurrent: 5 (Wave 2)
```

### Dependency Matrix

| Task | Depends On | Blocks | Wave |
|------|------------|--------|------|
| T1 | — | T5 | 1 |
| T2 | — | T6 | 1 |
| T3 | — | T5, T6, T7, T8, T9 | 1 |
| T4 | — | — | 1 |
| T5 | T1, T3 | T10 | 2 |
| T6 | T2, T3 | T10 | 2 |
| T7 | T3 | T10 | 2 |
| T8 | T3 | T11 | 2 |
| T9 | T3 | T10 | 2 |
| T10 | T5, T6, T7, T9 | T11 | 3 |
| T11 | T8, T10 | F1-F4 | 3 |

### Agent Dispatch Summary

| Wave | # Parallel | Tasks → Agent Category |
|------|------------|----------------------|
| 1 | **4** | T1 → `quick`, T2 → `quick`, T3 → `quick`, T4 → `quick` |
| 2 | **5** | T5 → `deep`, T6 → `unspecified-high`, T7 → `unspecified-high`, T8 → `quick`, T9 → `quick` |
| 3 | **2** | T10 → `deep`, T11 → `unspecified-high` |
| FINAL | **4** | F1 → `oracle`, F2 → `unspecified-high`, F3 → `unspecified-high`, F4 → `deep` |

---

## TODOs

- [ ] 1. Add wink-pos-tagger dependency + CJS→ESM spike test

  **What to do**:
  - Run `bun add wink-pos-tagger` to install the POS tagger
  - Run `bun add -D @types/wink-pos-tagger` if types exist (check npm first; if none exist, skip)
  - Create `src/infra/tone/formality-scorer.test.ts` with a single smoke test: import wink-pos-tagger, tag the sentence `"The quick brown fox jumps over the lazy dog."`, assert it returns tagged tokens with `.pos` properties matching Penn Treebank format (e.g., `DT`, `JJ`, `NN`, `VBZ`, `IN`)
  - Run `bun test src/infra/tone/formality-scorer.test.ts` — must pass
  - This verifies CJS→ESM interop works with the WXT/Vite build pipeline

  **Must NOT do**:
  - Do NOT implement the full formality scorer yet — just the dependency spike
  - Do NOT add compromise.js or any other NLP library

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single dependency install + 1 smoke test
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 2, 3, 4)
  - **Blocks**: Task 5
  - **Blocked By**: None

  **References**:
  - `package.json` — add dependency here
  - `src/infra/tone/emotion-mapper.test.ts:1-2` — Follow existing test pattern: `import { describe, it, expect } from 'bun:test'`
  - wink-pos-tagger API: `const tagger = posTagger(); tagger.tagSentence(text)` returns `Array<{value, tag, pos}>`

  **Acceptance Criteria**:
  - [ ] `bun add wink-pos-tagger` succeeds
  - [ ] `bun test src/infra/tone/formality-scorer.test.ts` → PASS (1 test)
  - [ ] Tagged output contains tokens with `.pos` matching `/^(DT|JJ|NN|VB|IN|RB|PRP|UH)/`

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: wink-pos-tagger imports and tags a sentence
    Tool: Bash (bun test)
    Preconditions: wink-pos-tagger installed via bun add
    Steps:
      1. Run `bun test src/infra/tone/formality-scorer.test.ts`
      2. Assert exit code 0
      3. Assert output contains "1 pass"
    Expected Result: Test passes — CJS→ESM interop confirmed
    Failure Indicators: Import error, missing .pos property, Vite CJS resolution failure
    Evidence: .sisyphus/evidence/task-1-pos-tagger-spike.txt

  Scenario: Package resolves in bun module system
    Tool: Bash
    Preconditions: wink-pos-tagger installed
    Steps:
      1. Run `bun -e "const p = require('wink-pos-tagger'); console.log(typeof p)"`
      2. Assert output is "function" or "object"
    Expected Result: Module loads without error
    Failure Indicators: MODULE_NOT_FOUND, Cannot find module
    Evidence: .sisyphus/evidence/task-1-module-resolve.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add wink-pos-tagger dependency with CJS import spike test`
  - Files: `package.json`, `bun.lockb`, `src/infra/tone/formality-scorer.test.ts`
  - Pre-commit: `bun test src/infra/tone/formality-scorer.test.ts`

---

- [ ] 2. Create VAD valence + Plutchik intensity lookup tables

  **What to do**:
  - Create `src/infra/tone/vad-constants.ts` exporting two constants:
    - `EMOTION_VALENCE: Record<string, number>` — Maps each of the 28 go_emotions labels to their NRC VAD valence score (0-1 scale, where 0=most negative, 1=most positive). Use these values sourced from NRC VAD Lexicon v2.1 (look up each emotion word):
      ```
      admiration: 0.845, amusement: 0.871, anger: 0.167, annoyance: 0.184,
      approval: 0.786, caring: 0.831, confusion: 0.275, curiosity: 0.680,
      desire: 0.700, disappointment: 0.125, disapproval: 0.194, disgust: 0.104,
      embarrassment: 0.148, excitement: 0.850, fear: 0.073, gratitude: 0.875,
      grief: 0.059, joy: 0.980, love: 0.922, nervousness: 0.153,
      optimism: 0.839, pride: 0.773, realization: 0.600, relief: 0.770,
      remorse: 0.200, sadness: 0.052, surprise: 0.600, neutral: 0.469
      ```
    - `EMOTION_INTENSITY: Record<string, number>` — Plutchik intensity hierarchy (0-1 scale). Primary emotions get 1.0, secondary 0.7, tertiary 0.4:
      ```
      love: 1.0, joy: 0.9, gratitude: 0.85, admiration: 0.75, excitement: 0.85,
      amusement: 0.7, approval: 0.5, caring: 0.7, desire: 0.7, optimism: 0.7,
      pride: 0.65, relief: 0.6, curiosity: 0.6, realization: 0.4, surprise: 0.5,
      anger: 0.9, disgust: 0.85, fear: 0.85, sadness: 0.85, grief: 1.0,
      annoyance: 0.5, disappointment: 0.6, disapproval: 0.5, embarrassment: 0.5,
      nervousness: 0.6, remorse: 0.6, confusion: 0.4, neutral: 0.1
      ```
  - Create `src/infra/tone/vad-constants.test.ts`:
    - Test that both maps have exactly 28 entries (one per EMOTION_LABELS entry)
    - Test that all valence values are in [0, 1] range
    - Test that all intensity values are in (0, 1] range
    - Test specific values: `joy` has highest valence (0.980), `sadness` has lowest (0.052)
    - Test that `neutral` has mid-range valence (~0.469)

  **Must NOT do**:
  - Do NOT implement the sentiment scorer function — just the constants
  - Do NOT import from NRC VAD Lexicon at runtime — these are hardcoded constants

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Pure constant definitions + straightforward tests
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 3, 4)
  - **Blocks**: Task 6
  - **Blocked By**: None

  **References**:
  - `src/infra/tone/types.ts:5-34` — EMOTION_LABELS array: these are the 28 labels to map
  - `src/infra/tone/emotion-mapper.ts:3-12` — POSITIVE_EMOTIONS / NEGATIVE_EMOTIONS groupings for cross-reference
  - NRC VAD Lexicon: https://saifmohammad.com/WebPages/nrc-vad.html — source for valence scores
  - Plutchik's emotion wheel: intensity gradations (ecstasy > joy > serenity)

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/vad-constants.test.ts` → PASS
  - [ ] EMOTION_VALENCE has 28 entries, all in [0, 1]
  - [ ] EMOTION_INTENSITY has 28 entries, all in (0, 1]

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Constants match EMOTION_LABELS taxonomy
    Tool: Bash (bun test)
    Preconditions: None
    Steps:
      1. Run `bun test src/infra/tone/vad-constants.test.ts`
      2. Assert all tests pass
    Expected Result: 28 entries in each map, all values in valid ranges
    Failure Indicators: Missing emotion label, out-of-range value
    Evidence: .sisyphus/evidence/task-2-vad-constants.txt

  Scenario: Valence ordering sanity check
    Tool: Bash (bun test)
    Preconditions: vad-constants.ts exists
    Steps:
      1. Assert EMOTION_VALENCE['joy'] > EMOTION_VALENCE['anger']
      2. Assert EMOTION_VALENCE['love'] > EMOTION_VALENCE['fear']
      3. Assert EMOTION_VALENCE['neutral'] is between 0.4 and 0.5
    Expected Result: Positive emotions have higher valence than negative ones
    Failure Indicators: Inverted valence (joy < anger)
    Evidence: .sisyphus/evidence/task-2-valence-ordering.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add VAD valence and Plutchik intensity lookup tables`
  - Files: `src/infra/tone/vad-constants.ts`, `src/infra/tone/vad-constants.test.ts`
  - Pre-commit: `bun test src/infra/tone/vad-constants.test.ts`

---

- [ ] 3. Update ToneProfile type to use numeric fields

  **What to do**:
  - Update `src/infra/tone/types.ts`:
    - Change `ToneProfile.formality` from `'formal' | 'casual' | 'mixed'` to `number` (0-1, where 0=casual, 1=formal)
    - Change `ToneProfile.sentiment` from `'positive' | 'neutral' | 'critical'` to `number` (0-1, where 0=negative, 1=positive)
    - Change `ToneProfile.verbosity` from `'concise' | 'detailed' | 'mixed'` to `number` (0-1, where 0=concise, 1=verbose)
    - Update `DEFAULT_TONE_PROFILE` to use numeric defaults: `formality: 0.5, verbosity: 0.5, sentiment: 0.469` (neutral valence)
  - Update `src/infra/tone/emotion-mapper.ts`:
    - Change `deriveFormality()` to return a number: `0.8` for formal, `0.2` for casual, `0.5` for mixed (temporary stubs — Task 5 replaces these)
    - Change `deriveSentiment()` to return a number: `0.8` for positive, `0.2` for critical, `0.5` for neutral (temporary stubs — Task 6 replaces)
    - Change `deriveVerbosity()` to return a number: `0.3` for concise, `0.7` for detailed, `0.5` for mixed (temporary stubs — Task 7 replaces)
  - Update `src/infra/tone/emotion-mapper.test.ts`:
    - Change all assertions from string comparisons (`toBe('formal')`) to numeric (`toBe(0.8)`)
    - buildToneProfile test: assert `profile.formality` is a number, `profile.verbosity` is a number, etc.
  - Update `src/infra/tone/types.test.ts`:
    - Assert `DEFAULT_TONE_PROFILE.formality` is 0.5 (not `'mixed'`)
  - Fix TypeScript compilation: run `bunx tsc --noEmit` and fix any type errors in consumers
    - `src/features/auto-interactions/index.ts` — the prompt template interpolates these fields; numbers interpolate fine into template strings, so this should compile without changes
    - `src/features/auto-interactions/auto-interactions.test.ts` — check for any string assertions on profile fields

  **Must NOT do**:
  - Do NOT implement real scoring logic — use stub numeric values that match the old 3-bucket meaning
  - Do NOT change the ToneProfiler class or its merge logic yet (Task 9)
  - Do NOT change extractDominantEmotions or POSITIVE_EMOTIONS/NEGATIVE_EMOTIONS (these are still used)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Type change + stub values + test assertion updates
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 2, 4)
  - **Blocks**: Tasks 5, 6, 7, 8, 9
  - **Blocked By**: None

  **References**:
  - `src/infra/tone/types.ts:81-92` — Current ToneProfile interface definition
  - `src/infra/tone/types.ts:98-104` — Current DEFAULT_TONE_PROFILE
  - `src/infra/tone/emotion-mapper.ts:22-58` — deriveFormality, deriveSentiment, deriveVerbosity functions to stub
  - `src/infra/tone/emotion-mapper.test.ts` — All tests that assert string values ('formal', 'casual', 'mixed', etc.)
  - `src/infra/tone/types.test.ts` — DEFAULT_TONE_PROFILE assertions
  - `src/features/auto-interactions/auto-interactions.test.ts` — May have profile field assertions

  **Acceptance Criteria**:
  - [ ] `bunx tsc --noEmit` → 0 errors
  - [ ] `bun test src/infra/tone/` → all pass
  - [ ] `bun test src/features/auto-interactions/` → all pass
  - [ ] ToneProfile.formality is `number` type, not string union

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: TypeScript compiles with new numeric ToneProfile
    Tool: Bash
    Preconditions: types.ts and emotion-mapper.ts updated
    Steps:
      1. Run `bunx tsc --noEmit`
      2. Assert exit code 0
    Expected Result: Zero type errors across entire codebase
    Failure Indicators: Type 'number' is not assignable to type 'formal' | 'casual' | 'mixed'
    Evidence: .sisyphus/evidence/task-3-tsc-check.txt

  Scenario: All tone-related tests pass with numeric stubs
    Tool: Bash (bun test)
    Preconditions: All test assertions updated to expect numbers
    Steps:
      1. Run `bun test src/infra/tone/`
      2. Assert all tests pass
      3. Run `bun test src/features/auto-interactions/`
      4. Assert all tests pass
    Expected Result: All tests green
    Failure Indicators: Expected 'formal' but received 0.8
    Evidence: .sisyphus/evidence/task-3-tests-pass.txt
  ```

  **Commit**: YES
  - Message: `refactor(tone): migrate ToneProfile to numeric formality/sentiment/verbosity`
  - Files: `src/infra/tone/types.ts`, `src/infra/tone/emotion-mapper.ts`, `src/infra/tone/emotion-mapper.test.ts`, `src/infra/tone/types.test.ts`
  - Pre-commit: `bun test src/infra/tone/ && bunx tsc --noEmit`

---

- [ ] 4. Remove Prompt 6 LLM call from intent labeling

  **What to do**:
  - Update `src/features/intent-labeling/scoring.ts`:
    - Remove `generateReasons` from `ScoringDeps` interface
    - Remove the `generateReasons` call inside `scoreLinks` (lines 106-107)
    - Set `reason` to a static template: `'Relevance score computed'` for all scored items (line 110 already has this as fallback — make it the only path)
    - Remove `reasonByUrl` map construction
  - Update `src/features/intent-labeling/badge-logic.ts`:
    - Change `getBadgeTooltip(score: number, reason: string)` to `getBadgeTooltip(score: number)` (remove `reason` parameter)
    - Return: `score >= 0.5` → `"High relevance (${Math.round(score * 100)}%)"`, else `"Moderate relevance (${Math.round(score * 100)}%)"`
  - Update `src/features/intent-labeling/index.ts`:
    - Remove the `generateReasons` function (lines 42-89) entirely
    - Remove `import { extractJsonFromLlm }` (no longer needed)
    - Remove `import { splitIntoParagraphs }` (no longer needed)
    - Remove `cachedParagraphs` variable
    - Remove `generateReasons` from the `deps` object passed to `scoreLinks`
    - Update `getBadgeTooltip` call (line 174): remove second argument (`item.reason`)
  - Update `src/features/intent-labeling/intent-labeling.test.ts`:
    - Remove `generateReasons` from `ScoringDeps` mock (lines 88-93)
    - Update tooltip tests (lines 71-79): assert new format `"High relevance (64%)"` instead of `"High relevance - Matches current project context"`
    - Remove batching tests that count `generateReasons` calls (lines 103-106, 123, 156, 168-170)
    - Remove `describe('intent labeling prompt context')` block (lines 260-343) — tests the LLM prompt that no longer exists
  - Update `src/features/intent-labeling/mount.test.ts` if it references `generateReasons` or `requestCompletion` for reasons

  **Must NOT do**:
  - Do NOT change scoreText / scoreTopics — the vector-based scoring is unchanged
  - Do NOT change badge colors or thresholds
  - Do NOT change page-detector.ts

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Removal-only refactor — deleting code, simplifying interfaces, updating tests
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Tasks 1, 2, 3)
  - **Blocks**: None
  - **Blocked By**: None

  **References**:
  - `src/features/intent-labeling/scoring.ts:1-6` — ScoringDeps interface with generateReasons to remove
  - `src/features/intent-labeling/scoring.ts:106-107` — The generateReasons call site to remove
  - `src/features/intent-labeling/index.ts:42-89` — The generateReasons function to delete entirely
  - `src/features/intent-labeling/badge-logic.ts:19-24` — getBadgeTooltip to simplify
  - `src/features/intent-labeling/intent-labeling.test.ts:71-79` — Tooltip assertions to update
  - `src/features/intent-labeling/intent-labeling.test.ts:82-172` — Scoring tests with generateReasons mocks
  - `src/features/intent-labeling/intent-labeling.test.ts:260-343` — Prompt context tests to delete
  - `src/features/intent-labeling/mount.test.ts` — Check for generateReasons references

  **Acceptance Criteria**:
  - [ ] `bun test src/features/intent-labeling/` → all pass
  - [ ] `generateReasons` does not appear in any non-test file under `src/features/intent-labeling/`
  - [ ] `requestCompletion` is not called from intent-labeling feature code
  - [ ] Tooltip format is `"High relevance (64%)"` not `"High relevance - reason"`

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Intent labeling tests pass without LLM call
    Tool: Bash (bun test)
    Preconditions: All generateReasons references removed
    Steps:
      1. Run `bun test src/features/intent-labeling/`
      2. Assert all tests pass
      3. Run `grep -r 'requestCompletion' src/features/intent-labeling/ --include='*.ts' -l` (exclude test files)
      4. Assert no results (no production code calls requestCompletion)
    Expected Result: All tests pass, no LLM call references in production code
    Failure Indicators: Test failure, residual requestCompletion call
    Evidence: .sisyphus/evidence/task-4-no-llm-call.txt

  Scenario: Tooltip format is static percentage
    Tool: Bash (bun test)
    Preconditions: badge-logic.ts updated
    Steps:
      1. Run `bun test src/features/intent-labeling/intent-labeling.test.ts`
      2. Assert tooltip test for score 0.64 returns "High relevance (64%)"
      3. Assert tooltip test for score 0.3 returns "Moderate relevance (30%)"
    Expected Result: Static percentage-based tooltips, no dynamic reason text
    Failure Indicators: Tooltip still contains reason string
    Evidence: .sisyphus/evidence/task-4-tooltip-format.txt
  ```

  **Commit**: YES
  - Message: `feat(intent-labeling): remove LLM call for tooltip reasons, use static percentage`
  - Files: `src/features/intent-labeling/scoring.ts`, `src/features/intent-labeling/badge-logic.ts`, `src/features/intent-labeling/index.ts`, `src/features/intent-labeling/intent-labeling.test.ts`, `src/features/intent-labeling/mount.test.ts`
  - Pre-commit: `bun test src/features/intent-labeling/`

---

- [ ] 5. Implement computeFormality (F-score + lexical + length-adaptive blending)

  **What to do**:
  - Create `src/infra/tone/formality-scorer.ts` (extend the spike test file from T1):
    - `computeHeylighenFScore(text: string): number` — Uses wink-pos-tagger to POS-tag text, counts nouns(NN*), adjectives(JJ*), prepositions(IN), articles(DT), pronouns(PRP*), verbs(VB*), adverbs(RB*), interjections(UH). Formula: `F = (noun + adj + prep + article − pronoun − verb − adverb − interjection + N) / (2 * N)` where N = total token count. Returns 0-1.
    - `computeLexicalFormality(text: string): number` — Pure regex/string analysis. Measures: contraction density (count of `n't|'re|'ll|'ve|'m|'d|'s` / word count), first/second person pronoun density (`I|me|my|you|your|we|us|our` / word count), slang marker count (hardcoded set: `gonna|wanna|dunno|ain't|gotta|kinda|sorta|lol|omg|btw|tbh|imo|ngl|fr|bruh|nah|yep|yeah|nope`), exclamation mark density. Combine: `1.0 - (contractionPenalty + pronounPenalty + slangPenalty + exclamationPenalty)` clamped to [0, 1].
    - `computeFormality(text: string): number` — The blended scorer. `α = Math.min(wordCount / 200, 0.7)`. Returns `α × fScore + (1 - α) × lexicalFormality`. For a 20-word comment α=0.07 (lexical dominates). For 200+ word post α=0.70 (F-score dominates).
  - Update `src/infra/tone/formality-scorer.test.ts` (extend from T1 spike):
    - Test computeHeylighenFScore: formal academic text → high score (>0.6), casual tweet → low score (<0.4)
    - Test computeLexicalFormality: text with contractions → lower score, text without → higher
    - Test computeFormality blending: short text (20 words) should be mostly lexical-driven; long text (200+ words) should be mostly F-score-driven
    - Test edge cases: empty string → 0.5 (neutral), single word → lexical-only

  **Must NOT do**:
  - Do NOT wire this into buildToneProfile yet — that's Task 10
  - Do NOT add compromise.js — wink-pos-tagger only
  - Do NOT fetch any external resources — all logic is local

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Algorithmic implementation requiring POS tag mapping and careful normalization
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 6, 7, 8, 9)
  - **Blocks**: Task 10
  - **Blocked By**: Task 1 (wink-pos-tagger), Task 3 (numeric types)

  **References**:
  - `src/infra/tone/formality-scorer.test.ts` — Spike test from Task 1, extend this file
  - Heylighen & Dewaele (1999) F-score formula: `F = (noun + adj + prep + det − pron − verb − adv − interj + 100) / 2`
  - wink-pos-tagger Penn Treebank tagset: NN(noun), VB(verb), JJ(adj), RB(adv), IN(prep), DT(det), PRP(pron), UH(interj)
  - `src/infra/tone/emotion-mapper.test.ts:1-2` — Test import pattern to follow

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/formality-scorer.test.ts` → all pass (8+ tests)
  - [ ] computeFormality("The findings indicate significant improvements.") > 0.6
  - [ ] computeFormality("lol yeah I don't think that's gonna work tbh") < 0.3
  - [ ] computeFormality returns value in [0, 1] for all inputs
  - [ ] Short text (< 30 words): lexical features drive > 80% of score

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Formal academic text scores high
    Tool: Bash (bun test)
    Preconditions: formality-scorer.ts implemented
    Steps:
      1. Run formality test with input "The empirical analysis demonstrates substantial correlation between the proposed methodology and observed outcomes."
      2. Assert computeFormality returns > 0.6
    Expected Result: Formal text → high formality score
    Failure Indicators: Score < 0.5 for clearly formal text
    Evidence: .sisyphus/evidence/task-5-formal-text.txt

  Scenario: Casual social media text scores low
    Tool: Bash (bun test)
    Preconditions: formality-scorer.ts implemented
    Steps:
      1. Run formality test with input "lol yeah I don't think that's gonna work tbh"
      2. Assert computeFormality returns < 0.3
    Expected Result: Casual text → low formality score
    Failure Indicators: Score > 0.4 for clearly casual text
    Evidence: .sisyphus/evidence/task-5-casual-text.txt

  Scenario: Length-adaptive blending works correctly
    Tool: Bash (bun test)
    Preconditions: formality-scorer.ts implemented
    Steps:
      1. Compute formality for a 15-word casual sentence
      2. Assert α ≈ 0.075 (lexical dominates at ~93%)
      3. Compute formality for a 300-word formal paragraph
      4. Assert α = 0.7 (F-score dominates at 70%)
    Expected Result: Short text weighted toward lexical, long text toward F-score
    Failure Indicators: α doesn't scale with word count
    Evidence: .sisyphus/evidence/task-5-blending.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): implement formality scorer with F-score + lexical blending`
  - Files: `src/infra/tone/formality-scorer.ts`, `src/infra/tone/formality-scorer.test.ts`
  - Pre-commit: `bun test src/infra/tone/formality-scorer.test.ts`

---

- [ ] 6. Implement computeValence (VAD weighted sentiment)

  **What to do**:
  - Create `src/infra/tone/sentiment-scorer.ts`:
    - `computeValence(emotions: EmotionScores): number` — For each emotion with score > 0, compute `emotionScore × EMOTION_VALENCE[label] × EMOTION_INTENSITY[label]`. Sum numerator and sum `emotionScore × EMOTION_INTENSITY[label]` as denominator. Return `numerator / denominator`. This gives an intensity-weighted valence where `love` (valence 0.922, intensity 1.0) dominates over `approval` (valence 0.786, intensity 0.5). Output is 0-1 where 0=negative, 0.5=neutral, 1=positive.
    - Handle edge case: if all emotion scores are 0, return 0.469 (neutral valence from VAD table).
  - Create `src/infra/tone/sentiment-scorer.test.ts`:
    - Test pure joy emotions → high valence (>0.8)
    - Test pure anger emotions → low valence (<0.2)
    - Test balanced joy+anger → near 0.5
    - Test that `love` at score 0.5 produces higher valence than `approval` at score 0.5 (intensity weighting)
    - Test empty emotions → 0.469 (neutral)
    - Test DEFAULT_EMOTION_SCORES (all zero except neutral:1) → ≈0.469

  **Must NOT do**:
  - Do NOT wire this into buildToneProfile yet — that's Task 10
  - Do NOT install NRC VAD Lexicon as a runtime dependency — values are from vad-constants.ts (Task 2)
  - Do NOT change the existing POSITIVE_EMOTIONS/NEGATIVE_EMOTIONS arrays — they may be used elsewhere

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Mathematical computation with careful edge-case handling
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 5, 7, 8, 9)
  - **Blocks**: Task 10
  - **Blocked By**: Task 2 (VAD constants), Task 3 (numeric types)

  **References**:
  - `src/infra/tone/vad-constants.ts` — EMOTION_VALENCE and EMOTION_INTENSITY (from Task 2)
  - `src/infra/tone/types.ts:40` — EmotionScores type definition
  - `src/infra/tone/types.ts:46-75` — DEFAULT_EMOTION_SCORES (all zero except neutral:1)
  - `src/infra/tone/emotion-mapper.ts:36-43` — Current deriveSentiment for comparison (being replaced)
  - `src/infra/tone/emotion-mapper.ts:3-12` — POSITIVE_EMOTIONS / NEGATIVE_EMOTIONS (reference only)

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/sentiment-scorer.test.ts` → all pass (6+ tests)
  - [ ] computeValence({joy: 0.9, optimism: 0.7}) > 0.8
  - [ ] computeValence({anger: 0.9, disgust: 0.7}) < 0.2
  - [ ] computeValence({joy: 0.5, anger: 0.5}) ≈ 0.5 (±0.1)
  - [ ] computeValence(DEFAULT_EMOTION_SCORES) ≈ 0.469

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Positive emotions produce high valence
    Tool: Bash (bun test)
    Preconditions: sentiment-scorer.ts implemented, vad-constants.ts exists
    Steps:
      1. Call computeValence({joy: 0.9, love: 0.8, gratitude: 0.7})
      2. Assert result > 0.85
    Expected Result: Strong positive emotions → high valence score
    Failure Indicators: Valence < 0.7 for strong positive input
    Evidence: .sisyphus/evidence/task-6-positive-valence.txt

  Scenario: Intensity weighting differentiates emotion strength
    Tool: Bash (bun test)
    Preconditions: sentiment-scorer.ts implemented
    Steps:
      1. Call computeValence({love: 0.5}) → store as valence_love
      2. Call computeValence({approval: 0.5}) → store as valence_approval
      3. Assert valence_love > valence_approval (love has higher intensity)
    Expected Result: Same score but love outweighs approval due to Plutchik intensity
    Failure Indicators: Equal valence for different-intensity emotions
    Evidence: .sisyphus/evidence/task-6-intensity-weighting.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): implement VAD valence-weighted sentiment scorer`
  - Files: `src/infra/tone/sentiment-scorer.ts`, `src/infra/tone/sentiment-scorer.test.ts`
  - Pre-commit: `bun test src/infra/tone/sentiment-scorer.test.ts`

---

- [ ] 7. Implement computeVerbosity (Coleman-Liau + TTR)

  **What to do**:
  - Create `src/infra/tone/verbosity-scorer.ts`:
    - `computeColemanLiau(text: string): number` — Formula: `CLI = 0.0588 * L - 0.296 * S - 15.8` where `L = (letterCount / wordCount) * 100`, `S = (sentenceCount / wordCount) * 100`. Normalize to 0-1: `clamp(CLI / 16, 0, 1)` (grade 0 → 0.0, grade 16+ → 1.0).
    - `computeTypeTkenRatio(text: string): number` — `uniqueWords.size / wordCount`. Returns 0-1 naturally.
    - `computeVerbosity(text: string): number` — Composite: `0.7 * normalizedCLI + 0.3 * (1 - ttr)`. CLI dominates (70%) because it measures structural complexity. TTR is inverted (low TTR = repetitive = verbose) and secondary (30%).
    - Helper: `countSentences(text: string): number` — Split on `[.!?]+`, filter empty. Min 1.
    - Helper: `countLetters(text: string): number` — Count `[a-zA-Z]` characters only.
    - Edge cases: empty text → 0.0 (concise), single word → 0.0.
  - Create `src/infra/tone/verbosity-scorer.test.ts`:
    - Test computeColemanLiau: simple sentence → low grade, complex sentence → high grade
    - Test computeTypeTkenRatio: "the the the the" → low TTR, "every word is unique" → high TTR
    - Test computeVerbosity composite: short simple text → low score, complex verbose text → high score
    - Test normalization boundaries: CLI < 0 → clamp to 0, CLI > 16 → clamp to 1
    - Test empty string → 0.0

  **Must NOT do**:
  - Do NOT install text-readability npm package — the Coleman-Liau formula is 3 lines
  - Do NOT implement syllable counting — Coleman-Liau is character-based by design
  - Do NOT implement MATTR — standard TTR is sufficient as a secondary (30%) signal
  - Do NOT wire into buildToneProfile — Task 10

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Mathematical formulas with careful normalization
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 5, 6, 8, 9)
  - **Blocks**: Task 10
  - **Blocked By**: Task 3 (numeric types)

  **References**:
  - Coleman-Liau formula: `0.0588L − 0.296S − 15.8` (L=letters/100words, S=sentences/100words)
  - `src/infra/tone/emotion-mapper.ts:45-58` — Current deriveVerbosity (being replaced) — follow the same text splitting pattern for sentence counting
  - `src/infra/tone/emotion-mapper.test.ts:95-119` — Current verbosity tests for comparison — replace these patterns

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/verbosity-scorer.test.ts` → all pass (7+ tests)
  - [ ] computeVerbosity("Hi.") < 0.2 (simple, concise)
  - [ ] computeVerbosity with a complex multi-clause sentence > 0.5
  - [ ] computeVerbosity returns value in [0, 1] for all inputs
  - [ ] Empty string → 0.0

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Simple concise text scores low
    Tool: Bash (bun test)
    Preconditions: verbosity-scorer.ts implemented
    Steps:
      1. Call computeVerbosity("Hello there.")
      2. Assert result < 0.2
    Expected Result: Short simple text → low verbosity
    Failure Indicators: High verbosity score for "Hello there."
    Evidence: .sisyphus/evidence/task-7-concise-text.txt

  Scenario: Complex verbose text scores high
    Tool: Bash (bun test)
    Preconditions: verbosity-scorer.ts implemented
    Steps:
      1. Call computeVerbosity("The comprehensive investigation of multifaceted socioeconomic phenomena necessitates a rigorous methodological framework that encompasses both qualitative and quantitative analytical approaches.")
      2. Assert result > 0.5
    Expected Result: Complex verbose text → high verbosity
    Failure Indicators: Low score for clearly verbose academic text
    Evidence: .sisyphus/evidence/task-7-verbose-text.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): implement verbosity scorer with Coleman-Liau + TTR`
  - Files: `src/infra/tone/verbosity-scorer.ts`, `src/infra/tone/verbosity-scorer.test.ts`
  - Pre-commit: `bun test src/infra/tone/verbosity-scorer.test.ts`

---

- [ ] 8. Create tone-to-prompt directive mapper functions

  **What to do**:
  - Create `src/infra/tone/prompt-directives.ts`:
    - `formalityDirective(score: number): string` — Maps 0-1 formality score to a categorical label + descriptor:
      - `> 0.7`: `"Tone: Formal. Use complete sentences, avoid contractions, professional vocabulary."`
      - `> 0.4`: `"Tone: Neutral. Natural language, balanced formality, contractions acceptable."`
      - `≤ 0.4`: `"Tone: Casual. Conversational style, contractions encouraged, relaxed vocabulary."`
    - `sentimentDirective(score: number): string` — Maps 0-1 valence to directive:
      - `> 0.65`: `"Mood: Warm and positive. Encouraging, optimistic language."`
      - `> 0.35`: `"Mood: Balanced and measured. Neutral, even-handed language."`
      - `≤ 0.35`: `"Mood: Serious and empathetic. Acknowledge concerns, solution-focused."`
    - `verbosityDirective(score: number): string` — Maps 0-1 verbosity to directive:
      - `> 0.6`: `"Length: Detailed. Elaborate explanations, thorough coverage."`
      - `> 0.3`: `"Length: Moderate. Clear and complete but not excessive."`
      - `≤ 0.3`: `"Length: Concise. Brief, to the point, no filler."`
  - Create `src/infra/tone/prompt-directives.test.ts`:
    - Test each function at boundary values (0.0, 0.35, 0.4, 0.65, 0.7, 1.0)
    - Test that all directives are non-empty strings
    - Test that directives contain the expected categorical label ("Formal", "Casual", etc.)

  **Must NOT do**:
  - Do NOT put continuous scores in the directive strings — research shows categorical+descriptors work better
  - Do NOT use more than 3 tiers per dimension — keeps prompt concise
  - Do NOT wire into auto-interactions/index.ts yet — Task 11

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Simple threshold-based mappers + straightforward tests
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 5, 6, 7, 9)
  - **Blocks**: Task 11
  - **Blocked By**: Task 3 (numeric types — to understand the 0-1 scale convention)

  **References**:
  - `src/features/auto-interactions/index.ts:73-79` — Current prompt template that these directives will replace
  - Research finding: arXiv:2505.13448 — categorical labels + descriptors outperform continuous scores for LLM tone control
  - Mail-0/Zero prompt patterns (GitHub) — production tone directives as reference

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/prompt-directives.test.ts` → all pass
  - [ ] formalityDirective(0.85) contains "Formal"
  - [ ] formalityDirective(0.2) contains "Casual"
  - [ ] sentimentDirective(0.8) contains "positive"
  - [ ] verbosityDirective(0.1) contains "Concise"

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Directive mappers produce correct categories at boundaries
    Tool: Bash (bun test)
    Preconditions: prompt-directives.ts implemented
    Steps:
      1. Run `bun test src/infra/tone/prompt-directives.test.ts`
      2. Assert all boundary tests pass
    Expected Result: All 9 threshold boundaries produce correct directives
    Failure Indicators: Wrong category at boundary value
    Evidence: .sisyphus/evidence/task-8-directives.txt

  Scenario: Directives contain descriptive guidance, not just labels
    Tool: Bash (bun test)
    Preconditions: prompt-directives.ts implemented
    Steps:
      1. Assert formalityDirective(0.8) length > 30 characters (not just "Formal")
      2. Assert sentimentDirective(0.8) length > 30 characters
      3. Assert each directive includes actionable guidance words
    Expected Result: Directives are categorical label + descriptors, not bare labels
    Failure Indicators: Directive is just "Formal" without descriptors
    Evidence: .sisyphus/evidence/task-8-directive-length.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): add prompt directive mappers for LLM tone control`
  - Files: `src/infra/tone/prompt-directives.ts`, `src/infra/tone/prompt-directives.test.ts`
  - Pre-commit: `bun test src/infra/tone/prompt-directives.test.ts`

---

- [ ] 9. Update tone-profiler merge logic for numeric fields

  **What to do**:
  - Update `src/features/auto-interactions/tone-profiler.ts`:
    - In `mergeProfiles()`: formality, sentiment, verbosity are now numbers. Merge by averaging: `merged.formality = (existing.formality + incoming.formality) / 2`, same for sentiment and verbosity.
    - Currently `mergeProfiles` does `{ ...incoming, emotions: merged }` — the spread already copies formality/sentiment/verbosity from `incoming`. Change to average them with `existing` instead.
  - Update `src/features/auto-interactions/auto-interactions.test.ts` if it tests profile merging or field values:
    - Adjust any assertions that check formality/sentiment/verbosity to expect numbers

  **Must NOT do**:
  - Do NOT change the ToneProfiler.refresh() flow — it still calls classifyTone → buildProfile → mergeProfiles
  - Do NOT change averageEmotions — it handles EmotionScores averaging (unchanged)

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Small change in merge function + test updates
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 5, 6, 7, 8)
  - **Blocks**: Task 10
  - **Blocked By**: Task 3 (numeric ToneProfile type)

  **References**:
  - `src/features/auto-interactions/tone-profiler.ts:50-66` — mergeProfiles function to update
  - `src/infra/tone/types.ts:81-92` — ToneProfile interface (now numeric after Task 3)
  - `src/features/auto-interactions/auto-interactions.test.ts` — Test file to update

  **Acceptance Criteria**:
  - [ ] `bun test src/features/auto-interactions/` → all pass
  - [ ] mergeProfiles averages numeric formality/sentiment/verbosity between existing and incoming

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Profile merge averages numeric fields
    Tool: Bash (bun test)
    Preconditions: tone-profiler.ts updated with numeric merge
    Steps:
      1. Run `bun test src/features/auto-interactions/`
      2. Assert merge of {formality: 0.8} + {formality: 0.4} → {formality: 0.6}
    Expected Result: Numeric averaging works for all three fields
    Failure Indicators: Merge produces NaN or uses old string logic
    Evidence: .sisyphus/evidence/task-9-merge-numeric.txt
  ```

  **Commit**: YES (groups with T10)
  - Message: `refactor(tone): update profile merge logic for numeric fields`
  - Files: `src/features/auto-interactions/tone-profiler.ts`, `src/features/auto-interactions/auto-interactions.test.ts`
  - Pre-commit: `bun test src/features/auto-interactions/`

---

- [ ] 10. Rewrite buildToneProfile + wire new scorers

  **What to do**:
  - Update `src/infra/tone/emotion-mapper.ts`:
    - Import `computeFormality` from `./formality-scorer.ts`
    - Import `computeValence` from `./sentiment-scorer.ts`
    - Import `computeVerbosity` from `./verbosity-scorer.ts`
    - Rewrite `buildToneProfile(emotions: EmotionScores, text: string): ToneProfile`:
      ```
      return {
        formality: computeFormality(text),
        verbosity: computeVerbosity(text),
        sentiment: computeValence(emotions),
        emotions,
        dominantEmotions: extractDominantEmotions(emotions),
      };
      ```
    - Remove the stub `deriveFormality`, `deriveSentiment`, `deriveVerbosity` functions (from Task 3)
    - Keep `extractDominantEmotions` — it's still used in the prompt
    - Keep `POSITIVE_EMOTIONS` / `NEGATIVE_EMOTIONS` exports — check if they're imported elsewhere; if not used outside this file, remove them. If used (e.g. by handlers.ts tone scoring), keep them.
  - Update `src/infra/tone/emotion-mapper.test.ts`:
    - Replace stub-value assertions with meaningful assertions:
      - `buildToneProfile({joy: 0.9, ...}, "Short text.").sentiment` should be > 0.8 (high valence for joy)
      - `buildToneProfile({anger: 0.9}, "text").sentiment` should be < 0.2 (low valence for anger)
      - `buildToneProfile(emotions, "The comprehensive analysis...").verbosity` should be > 0.4
    - Remove tests for deriveFormality/deriveSentiment/deriveVerbosity (they no longer exist)
    - Keep tests for extractDominantEmotions and POSITIVE_EMOTIONS/NEGATIVE_EMOTIONS if they're still exported

  **Must NOT do**:
  - Do NOT change the function signature of buildToneProfile — it stays `(emotions, text) => ToneProfile`
  - Do NOT change extractDominantEmotions
  - Do NOT modify any scorer function logic — they're already tested in T5/T6/T7

  **Recommended Agent Profile**:
  - **Category**: `deep`
    - Reason: Integration task that wires multiple modules together and rewrites the primary test file
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3 (with Task 11, but T11 depends on T10)
  - **Blocks**: Task 11
  - **Blocked By**: Tasks 5, 6, 7, 9

  **References**:
  - `src/infra/tone/emotion-mapper.ts` — The file being rewritten
  - `src/infra/tone/formality-scorer.ts` — computeFormality (from Task 5)
  - `src/infra/tone/sentiment-scorer.ts` — computeValence (from Task 6)
  - `src/infra/tone/verbosity-scorer.ts` — computeVerbosity (from Task 7)
  - `src/infra/tone/emotion-mapper.test.ts` — Tests to rewrite
  - `src/infra/tone/types.ts:81-92` — ToneProfile interface (numeric after Task 3)

  **Acceptance Criteria**:
  - [ ] `bun test src/infra/tone/` → all pass
  - [ ] `deriveFormality` / `deriveSentiment` / `deriveVerbosity` no longer exported from emotion-mapper.ts
  - [ ] buildToneProfile produces numeric formality/sentiment/verbosity using real scorers (not stubs)
  - [ ] `bunx tsc --noEmit` → 0 errors

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: buildToneProfile produces real scored profile
    Tool: Bash (bun test)
    Preconditions: All scorers wired into buildToneProfile
    Steps:
      1. Run `bun test src/infra/tone/`
      2. Assert all tests pass
      3. Verify buildToneProfile({joy: 0.9, optimism: 0.6}, "Short text.") produces:
         - formality: a number in [0, 1]
         - sentiment: > 0.7 (joy-dominated)
         - verbosity: < 0.3 (short text)
         - dominantEmotions: [{label: 'joy', ...}]
    Expected Result: Full integration of all three scorers
    Failure Indicators: Stubs still returning hardcoded values, import errors
    Evidence: .sisyphus/evidence/task-10-integration.txt

  Scenario: No residual stub functions
    Tool: Bash (grep)
    Preconditions: emotion-mapper.ts rewritten
    Steps:
      1. grep for 'deriveFormality\|deriveSentiment\|deriveVerbosity' in src/infra/tone/emotion-mapper.ts
      2. Assert 0 matches
    Expected Result: Old stub functions completely removed
    Failure Indicators: Stub functions still present
    Evidence: .sisyphus/evidence/task-10-no-stubs.txt
  ```

  **Commit**: YES
  - Message: `feat(tone): wire formality/sentiment/verbosity scorers into buildToneProfile`
  - Files: `src/infra/tone/emotion-mapper.ts`, `src/infra/tone/emotion-mapper.test.ts`
  - Pre-commit: `bun test src/infra/tone/`

---

- [ ] 11. Update Prompt 5 in auto-interactions with directive mappers

  **What to do**:
  - Update `src/features/auto-interactions/index.ts`:
    - Import `formalityDirective`, `sentimentDirective`, `verbosityDirective` from `../../infra/tone/prompt-directives.ts`
    - Replace the current system prompt construction (line 75) from:
      ```
      `Generate a reply matching this tone: formality=${params.toneProfile.formality}, sentiment=${params.toneProfile.sentiment}, verbosity=${params.toneProfile.verbosity}${emotions}. Platform: ${params.platform}. ${maxLength}`
      ```
      To:
      ```
      `Generate a reply.\n${formalityDirective(params.toneProfile.formality)}\n${sentimentDirective(params.toneProfile.sentiment)}\n${verbosityDirective(params.toneProfile.verbosity)}${emotions ? `\nEmotions: ${params.toneProfile.dominantEmotions.map(e => e.label).join(', ')}.` : ''}\nPlatform: ${params.platform}. ${maxLength ? `Max ${params.maxLength} chars.` : ''}`
      ```
  - Update `src/features/auto-interactions/auto-interactions.test.ts`:
    - Assert the system prompt contains directive text (e.g., `"Tone: Formal"` or `"Tone: Casual"`) instead of `"formality=formal"`
    - Assert the prompt does NOT contain raw numeric values like `"formality=0.82"`
    - Assert emotions are still present in the prompt as comma-separated labels

  **Must NOT do**:
  - Do NOT expose raw continuous scores in the prompt (e.g., `formality=0.82`) — use directive functions
  - Do NOT change the reply-generator.ts interface — it passes ToneProfile through, the prompt construction is in index.ts
  - Do NOT change the threadContext or platform logic

  **Recommended Agent Profile**:
  - **Category**: `unspecified-high`
    - Reason: Prompt engineering with specific format requirements + test updates
  - **Skills**: []

  **Parallelization**:
  - **Can Run In Parallel**: NO (depends on T10 completing first for end-to-end correctness)
  - **Parallel Group**: Wave 3 (after T10)
  - **Blocks**: F1-F4
  - **Blocked By**: Tasks 8, 10

  **References**:
  - `src/features/auto-interactions/index.ts:70-83` — Current prompt construction to replace
  - `src/infra/tone/prompt-directives.ts` — Directive mapper functions (from Task 8)
  - `src/features/auto-interactions/auto-interactions.test.ts` — Test file to update
  - `src/features/auto-interactions/reply-generator.ts:4-11` — ReplyGeneratorDeps interface (unchanged)

  **Acceptance Criteria**:
  - [ ] `bun test src/features/auto-interactions/` → all pass
  - [ ] System prompt contains `"Tone: "` followed by "Formal"/"Neutral"/"Casual"
  - [ ] System prompt does NOT contain `"formality=0."` (no raw scores)
  - [ ] System prompt still contains emotion labels when present
  - [ ] `bunx tsc --noEmit` → 0 errors

  **QA Scenarios (MANDATORY):**

  ```
  Scenario: Prompt uses categorical directives not raw scores
    Tool: Bash (bun test)
    Preconditions: auto-interactions/index.ts updated with directive mappers
    Steps:
      1. Run `bun test src/features/auto-interactions/`
      2. Assert system prompt contains "Tone:" directive text
      3. Assert system prompt does NOT contain patterns like "formality=0." or "sentiment=0."
      4. Assert system prompt contains "Emotions:" with comma-separated labels
    Expected Result: Prompt uses human-readable directives
    Failure Indicators: Raw numbers in prompt, missing directives
    Evidence: .sisyphus/evidence/task-11-prompt-format.txt

  Scenario: Full auto-interactions test suite passes
    Tool: Bash (bun test)
    Preconditions: All tone pipeline changes complete
    Steps:
      1. Run `bun test src/features/auto-interactions/`
      2. Assert exit code 0
      3. Assert no skipped tests
    Expected Result: All auto-interactions tests pass end-to-end
    Failure Indicators: Any test failure
    Evidence: .sisyphus/evidence/task-11-full-suite.txt
  ```

  **Commit**: YES
  - Message: `feat(auto-interactions): update reply prompt with categorical tone directives`
  - Files: `src/features/auto-interactions/index.ts`, `src/features/auto-interactions/auto-interactions.test.ts`
  - Pre-commit: `bun test src/features/auto-interactions/`

---

## Final Verification Wave (MANDATORY — after ALL implementation tasks)

> 4 review agents run in PARALLEL. ALL must APPROVE. Rejection → fix → re-run.

- [ ] F1. **Plan Compliance Audit** — `oracle`
  Read the plan end-to-end. For each "Must Have": verify implementation exists (read file, run command). For each "Must NOT Have": search codebase for forbidden patterns — reject with file:line if found. Check evidence files exist in .sisyphus/evidence/. Compare deliverables against plan.
  Output: `Must Have [N/N] | Must NOT Have [N/N] | Tasks [N/N] | VERDICT: APPROVE/REJECT`

- [ ] F2. **Code Quality Review** — `unspecified-high`
  Run `bunx tsc --noEmit` + `bun test`. Review all changed files for: `as any`/`@ts-ignore`, empty catches, console.log in prod, commented-out code, unused imports. Check AI slop: excessive comments, over-abstraction, generic names. Verify wink-pos-tagger import works correctly.
  Output: `Build [PASS/FAIL] | Tests [N pass/N fail] | Files [N clean/N issues] | VERDICT`

- [ ] F3. **Full Test Suite Run** — `unspecified-high`
  Run `bun test src/infra/tone/` and `bun test src/features/auto-interactions/` and `bun test src/features/intent-labeling/`. Verify all pass. Check no `generateReasons` references remain in intent-labeling production code. Check no `deriveFormality`/`deriveSentiment`/`deriveVerbosity` remain in emotion-mapper.ts.
  Output: `Tone tests [N/N] | Auto-interactions [N/N] | Intent-labeling [N/N] | VERDICT`

- [ ] F4. **Scope Fidelity Check** — `deep`
  For each task: read "What to do", read actual diff (git log/diff). Verify 1:1 — everything in spec was built (no missing), nothing beyond spec was built (no creep). Check "Must NOT do" compliance. Detect cross-task contamination: Task N touching Task M's files. Flag unaccounted changes.
  Output: `Tasks [N/N compliant] | Contamination [CLEAN/N issues] | Unaccounted [CLEAN/N files] | VERDICT`

---

## Commit Strategy

| After Task | Message | Files | Verification |
|------------|---------|-------|--------------|
| 1 | `feat(tone): add wink-pos-tagger dependency with CJS import spike test` | package.json, bun.lockb, formality-scorer.test.ts | bun test formality-scorer.test.ts |
| 2 | `feat(tone): add VAD valence and Plutchik intensity lookup tables` | vad-constants.ts, vad-constants.test.ts | bun test vad-constants.test.ts |
| 3 | `refactor(tone): migrate ToneProfile to numeric formality/sentiment/verbosity` | types.ts, emotion-mapper.ts, emotion-mapper.test.ts, types.test.ts | bun test src/infra/tone/ && tsc --noEmit |
| 4 | `feat(intent-labeling): remove LLM call for tooltip reasons, use static percentage` | scoring.ts, badge-logic.ts, index.ts, tests | bun test src/features/intent-labeling/ |
| 5 | `feat(tone): implement formality scorer with F-score + lexical blending` | formality-scorer.ts, formality-scorer.test.ts | bun test formality-scorer.test.ts |
| 6 | `feat(tone): implement VAD valence-weighted sentiment scorer` | sentiment-scorer.ts, sentiment-scorer.test.ts | bun test sentiment-scorer.test.ts |
| 7 | `feat(tone): implement verbosity scorer with Coleman-Liau + TTR` | verbosity-scorer.ts, verbosity-scorer.test.ts | bun test verbosity-scorer.test.ts |
| 8 | `feat(tone): add prompt directive mappers for LLM tone control` | prompt-directives.ts, prompt-directives.test.ts | bun test prompt-directives.test.ts |
| 9 | `refactor(tone): update profile merge logic for numeric fields` | tone-profiler.ts, auto-interactions.test.ts | bun test src/features/auto-interactions/ |
| 10 | `feat(tone): wire formality/sentiment/verbosity scorers into buildToneProfile` | emotion-mapper.ts, emotion-mapper.test.ts | bun test src/infra/tone/ |
| 11 | `feat(auto-interactions): update reply prompt with categorical tone directives` | auto-interactions index.ts, test.ts | bun test src/features/auto-interactions/ |

---

## Success Criteria

### Verification Commands
```bash
bun test src/infra/tone/           # All tone infrastructure tests pass
bun test src/features/auto-interactions/  # Reply generation works with new prompt
bun test src/features/intent-labeling/    # No LLM call, static tooltips
bunx tsc --noEmit                  # Zero type errors
```

### Final Checklist
- [ ] ToneProfile.formality / .sentiment / .verbosity are `number` (0-1), not string unions
- [ ] wink-pos-tagger installed and functioning in bun test environment
- [ ] Formality uses F-score + lexical features with length-adaptive blending
- [ ] Sentiment uses VAD valence-weighted scoring with Plutchik intensity
- [ ] Verbosity uses Coleman-Liau + TTR composite
- [ ] Prompt 5 uses categorical+descriptor directives (not raw scores)
- [ ] Prompt 6 LLM call completely removed from intent labeling
- [ ] All tests pass, zero type errors
- [ ] No `generateReasons` in intent-labeling production code
- [ ] No `deriveFormality`/`deriveSentiment`/`deriveVerbosity` in emotion-mapper.ts
