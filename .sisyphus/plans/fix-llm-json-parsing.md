# Fix LLM JSON Parsing — Handle Markdown-Wrapped Responses

## TL;DR

> **Quick Summary**: LLM responses containing JSON are sometimes wrapped in markdown code fences (`` ```json ... ``` ``), causing `JSON.parse()` to fail silently across 4 features. Create a shared extraction utility and apply it everywhere.
>
> **Deliverables**:
> - Shared `extractJsonFromLlm()` utility with full test coverage
> - All 4 JSON-parsing features patched to use the shared utility
> - Existing tests updated to cover markdown-wrapped responses
>
> **Estimated Effort**: Short
> **Parallel Execution**: YES — 2 waves
> **Critical Path**: Task 1 → Tasks 2-5 (parallel)

---

## Context

### Original Request
User reported: "I can't see the predictive payload despite the LLM is returning correct prediction." Confirmed the LLM response is visible from the service worker and the JSON is wrapped in markdown code fences.

### Interview Summary
**Key Discussions**:
- User confirmed the raw LLM response is correct (visible from service worker)
- Response format is JSON wrapped in `` ```json ... ``` `` code blocks
- User wants both formats (clean JSON and markdown-wrapped) to work, so the extension is model-agnostic

**Research Findings**:
- **Codebase already has a localized fix**: `src/infra/extraction/plan-generator.ts:44` strips markdown fences with `raw.trim().replace(/^```json?\n?/, '').replace(/\n?```$/, '')` — but this is not shared
- **`src/infra/llm/strip-think-tags.ts`** exists as precedent for LLM response post-processing utilities in `src/infra/llm/`
- **4 features** do raw `JSON.parse(response)` on LLM output with no markdown handling:
  1. `predictive-preload/index.ts:234` — prediction JSON array
  2. `web-summaries/index.ts:102` — summary JSON object
  3. `auto-interactions/index.ts:67` — tone profile JSON object
  4. `intent-labeling/index.ts:104` — intent label JSON array
- **GitHub consensus** (karakeep, google/A2UI, antiwork/shortest, langchain4j, 20+ repos): layered approach — try raw parse first, then strip code fences, then bracket-based fallback
- **Common regex**: `/```(?:json)?\s*([\s\S]*?)\s*```/` handles both `` ```json `` and bare `` ``` ``

### Metis Review
Replaced by extensive parallel research (explore agent + librarian agent + 5 GitHub searches + 3 web searches). Key gaps addressed:
- **Scope**: All 4 affected features, not just predictive-preload
- **Edge cases**: Multiple code block formats, text before/after JSON, nested brackets
- **Precedent**: Existing `plan-generator.ts` pattern and `strip-think-tags.ts` utility structure

---

## Work Objectives

### Core Objective
Create a shared, model-agnostic JSON extraction utility that handles both clean JSON and markdown-wrapped JSON responses from any LLM provider, and apply it across all affected features.

### Concrete Deliverables
- `src/infra/llm/extract-json.ts` — shared utility
- `src/infra/llm/extract-json.test.ts` — co-located tests
- 4 feature files patched to use the shared utility
- 4 feature test files updated with markdown-wrapped response cases

### Definition of Done
- [ ] `bun test src/infra/llm/extract-json.test.ts` passes
- [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` passes
- [ ] `bun test src/features/web-summaries/` passes
- [ ] `bun test src/features/auto-interactions/` passes
- [ ] `bun test src/features/intent-labeling/` passes

### Must Have
- Both clean JSON and markdown-wrapped JSON parse successfully
- `` ```json `` and bare `` ``` `` fences both handled
- Handles text before/after code fences (LLM chattiness)
- Handles JSON arrays `[...]` and objects `{...}`
- All 4 features use the shared utility

### Must NOT Have (Guardrails)
- DO NOT modify the LLM client (`src/infra/llm/client.ts`) — keep extraction at call site, not in transport layer. Different features may want raw text responses.
- DO NOT add external parsing libraries — this is a simple regex + JSON.parse, no dependency needed
- DO NOT change the LLM system prompts — the utility must handle whatever format comes back
- DO NOT refactor the feature module structure — only change the JSON parsing line in each feature
- DO NOT remove existing try-catch error handling — augment, don't replace

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
> ALL verification is executed by the agent using tools.

### Test Decision
- **Infrastructure exists**: YES (`bun test`)
- **Automated tests**: TDD (RED → GREEN → REFACTOR)
- **Framework**: `bun test` (per AGENTS.md)

### TDD Flow Per Task
1. **RED**: Write failing test first (test file exists, implementation doesn't or is incomplete)
2. **GREEN**: Implement minimum code to pass
3. **REFACTOR**: Clean up while tests still pass

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately):
└── Task 1: Create shared extractJsonFromLlm utility (TDD)

Wave 2 (After Wave 1):
├── Task 2: Patch predictive-preload
├── Task 3: Patch web-summaries
├── Task 4: Patch auto-interactions
└── Task 5: Patch intent-labeling
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 2, 3, 4, 5 | None |
| 2 | 1 | None | 3, 4, 5 |
| 3 | 1 | None | 2, 4, 5 |
| 4 | 1 | None | 2, 3, 5 |
| 5 | 1 | None | 2, 3, 4 |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Agents |
|------|-------|-------------------|
| 1 | 1 | `task(category="quick", load_skills=[], ...)` |
| 2 | 2, 3, 4, 5 | Dispatch parallel, each `task(category="quick", load_skills=[], ...)` |

---

## TODOs

- [ ] 1. Create shared `extractJsonFromLlm` utility (TDD)

  **What to do**:
  - RED: Create `src/infra/llm/extract-json.test.ts` with test cases:
    - Clean JSON object `{"key":"value"}` → parses successfully
    - Clean JSON array `[{"url":"..."}]` → parses successfully
    - `` ```json\n{"key":"value"}\n``` `` → strips fences, parses successfully
    - `` ```\n{"key":"value"}\n``` `` → strips bare fences (no language tag), parses successfully
    - `` ```json\n[{"url":"...","title":"...","confidence":0.9}]\n``` `` → strips fences from array
    - Text before JSON: `"Here is the result:\n[{...}]"` → extracts JSON
    - Text before code block: `"Sure, here you go:\n```json\n{...}\n```"` → strips wrapping text and fences
    - Empty string → returns empty string
    - Non-JSON text → returns original text unchanged (let caller's JSON.parse handle the error)
    - Whitespace around fences: `"  \`\`\`json  \n{...}\n  \`\`\`  "` → handles trimming
  - GREEN: Create `src/infra/llm/extract-json.ts` exporting `extractJsonFromLlm(raw: string): string`
    - Implementation strategy (layered, per GitHub consensus):
      1. Trim input
      2. Try to match code fence regex: `/```(?:json|JSON)?\s*\n?([\s\S]*?)\n?\s*```/`
      3. If match found, return captured group (the inner content), trimmed
      4. If no match, return trimmed input as-is (handles clean JSON case — let caller parse)
    - This is a **string extraction** utility, NOT a JSON parser. It returns a cleaned string. The caller still does `JSON.parse()`.
  - REFACTOR: Ensure clean code, add JSDoc comment
  - Run: `bun test src/infra/llm/extract-json.test.ts`

  **Must NOT do**:
  - Do NOT make this function call `JSON.parse` itself — keep it pure string transformation
  - Do NOT add JSON repair/fixing logic — scope is only code fence stripping
  - Do NOT handle streaming responses — this is for complete response strings only

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single utility file + test file, well-scoped, <30 min
  - **Skills**: `[]`
    - No special skills needed for a utility function
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI involved

  **Parallelization**:
  - **Can Run In Parallel**: NO (Wave 1 — must complete first)
  - **Parallel Group**: Wave 1 (alone)
  - **Blocks**: Tasks 2, 3, 4, 5
  - **Blocked By**: None

  **References**:

  **Pattern References** (existing code to follow):
  - `src/infra/llm/strip-think-tags.ts` — Follow this exact file structure pattern: export a single pure function with regex-based text transformation. This is the direct precedent for LLM response post-processing utilities in this codebase.
  - `src/infra/llm/strip-think-tags.test.ts` — Follow this test structure: describe block with individual `it()` cases for each edge case, co-located test file.
  - `src/infra/extraction/plan-generator.ts:44` — Existing markdown fence regex to reference: `raw.trim().replace(/^```json?\n?/, '').replace(/\n?```$/, '')`. This is close but only handles fences at start/end of string — the new utility should also handle text before/after fences.

  **External References** (consensus patterns from GitHub):
  - `karakeep-app/karakeep` `apps/workers/workers/inference/tagging.ts:38-48` — Best layered approach: try raw parse → regex extract from code fences. Pattern: `/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i`
  - `google/A2UI` `specification/v0_10/eval/src/utils.ts:17` — `extractJsonFromMarkdown` using `/```json\s*([\s\S]*?)\s*```/g`
  - Common pattern from 10+ repos: `result.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()`

  **Acceptance Criteria**:
  - [ ] Test file created: `src/infra/llm/extract-json.test.ts`
  - [ ] All test cases listed above pass
  - [ ] `bun test src/infra/llm/extract-json.test.ts` → PASS (10+ tests, 0 failures)
  - [ ] Utility file created: `src/infra/llm/extract-json.ts`
  - [ ] Function signature: `export function extractJsonFromLlm(raw: string): string`
  - [ ] Function is pure (no side effects, no imports beyond types)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Utility correctly strips markdown fences from JSON
    Tool: Bash (bun test)
    Preconditions: src/infra/llm/extract-json.ts and .test.ts exist
    Steps:
      1. Run: bun test src/infra/llm/extract-json.test.ts
      2. Assert: Exit code 0
      3. Assert: Output shows all tests passing (0 failures)
    Expected Result: All edge cases pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(llm): add extractJsonFromLlm utility for markdown fence stripping`
  - Files: `src/infra/llm/extract-json.ts`, `src/infra/llm/extract-json.test.ts`
  - Pre-commit: `bun test src/infra/llm/extract-json.test.ts`

---

- [ ] 2. Patch predictive-preload to use `extractJsonFromLlm` (TDD)

  **What to do**:
  - RED: Add test case to `src/features/predictive-preload/predictive-preload.test.ts`:
    - Test: when LLM returns markdown-wrapped JSON prediction, bubble still shows correctly
    - Mock `sendMessageStub` to return `` ```json\n[{"url":"https://example.com/next-1","title":"Next one","confidence":0.91}]\n``` ``
    - Assert bubble renders with `display: block` and correct title/summary
  - GREEN: In `src/features/predictive-preload/index.ts`:
    - Import `extractJsonFromLlm` from `../../infra/llm/extract-json.ts`
    - Line 234: Change `const parsed = JSON.parse(response)` to `const parsed = JSON.parse(extractJsonFromLlm(response))`
  - REFACTOR: Verify existing tests still pass
  - Run: `bun test src/features/predictive-preload/predictive-preload.test.ts`

  **Must NOT do**:
  - Do NOT change the LLM system prompt
  - Do NOT modify the Predictor class or PreSummarizer class
  - Do NOT change the bubble rendering logic
  - Do NOT touch the second `sendMessage` call (summarization) — it returns text, not JSON

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single import + one-line change + one test case
  - **Skills**: `[]`
  - **Skills Evaluated but Omitted**:
    - `frontend-ui-ux`: No UI changes, only data parsing

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 3, 4, 5)
  - **Blocks**: None
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/features/predictive-preload/index.ts:232-256` — Current JSON parsing code to patch. The `JSON.parse(response)` on line 234 is the exact line to change.
  - `src/features/predictive-preload/predictive-preload.test.ts:350-373` — Existing test `'mount runs prediction pipeline and shows up-next bubble'` at line 350. The new test should follow this same pattern but with a markdown-wrapped mock response.
  - `src/infra/llm/extract-json.ts` — The utility created in Task 1 to import.

  **Acceptance Criteria**:
  - [ ] New test added: markdown-wrapped prediction response renders bubble correctly
  - [ ] Import added: `extractJsonFromLlm` from `../../infra/llm/extract-json.ts`
  - [ ] Line 234 changed to: `const parsed = JSON.parse(extractJsonFromLlm(response))`
  - [ ] `bun test src/features/predictive-preload/predictive-preload.test.ts` → PASS (all existing + new tests, 0 failures)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Predictive preload handles markdown-wrapped LLM response
    Tool: Bash (bun test)
    Preconditions: Task 1 complete, extract-json utility exists
    Steps:
      1. Run: bun test src/features/predictive-preload/predictive-preload.test.ts
      2. Assert: Exit code 0
      3. Assert: Output contains new test name (markdown-wrapped variant)
      4. Assert: All existing tests still pass (0 regressions)
    Expected Result: All tests pass including new markdown-wrapped case
    Evidence: Terminal output captured

  Scenario: Existing clean-JSON tests still pass (regression check)
    Tool: Bash (bun test)
    Preconditions: Change applied
    Steps:
      1. Run: bun test src/features/predictive-preload/predictive-preload.test.ts --reporter verbose
      2. Assert: 'mount runs prediction pipeline and shows up-next bubble' passes
      3. Assert: 'wires LLM sendMessage dependencies' passes
    Expected Result: Zero regressions
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with 3, 4, 5)
  - Message: `fix(predictive-preload): handle markdown-wrapped LLM JSON responses`
  - Files: `src/features/predictive-preload/index.ts`, `src/features/predictive-preload/predictive-preload.test.ts`
  - Pre-commit: `bun test src/features/predictive-preload/predictive-preload.test.ts`

---

- [ ] 3. Patch web-summaries to use `extractJsonFromLlm`

  **What to do**:
  - RED: Add test case for markdown-wrapped summarization response in web-summaries test file
  - GREEN: In `src/features/web-summaries/index.ts`:
    - Import `extractJsonFromLlm` from `../../infra/llm/extract-json.ts`
    - Line 102: Change `return JSON.parse(response)` to `return JSON.parse(extractJsonFromLlm(response))`
  - REFACTOR: Verify existing tests still pass
  - Run: `bun test src/features/web-summaries/`

  **Must NOT do**:
  - Do NOT modify the summarization thread logic
  - Do NOT change the fallback `{ bullets: [], sources: [] }`

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single import + one-line change
  - **Skills**: `[]`

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 2, 4, 5)
  - **Blocks**: None
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/features/web-summaries/index.ts:101-106` — Current try-catch JSON parsing to patch. Line 102 is the exact line.
  - `src/features/web-summaries/mount.test.ts` — Existing test file for web-summaries mount behavior.
  - `src/infra/llm/extract-json.ts` — The utility created in Task 1.

  **Acceptance Criteria**:
  - [ ] Import added: `extractJsonFromLlm`
  - [ ] Line 102 changed to use `extractJsonFromLlm(response)`
  - [ ] New test case added for markdown-wrapped response
  - [ ] `bun test src/features/web-summaries/` → PASS (0 failures)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Web summaries handles markdown-wrapped JSON
    Tool: Bash (bun test)
    Preconditions: Task 1 complete
    Steps:
      1. Run: bun test src/features/web-summaries/
      2. Assert: Exit code 0
      3. Assert: All tests pass including new markdown case
    Expected Result: Zero failures
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with 2, 4, 5)
  - Message: `fix(web-summaries): handle markdown-wrapped LLM JSON responses`
  - Files: `src/features/web-summaries/index.ts`, web-summaries test file
  - Pre-commit: `bun test src/features/web-summaries/`

---

- [ ] 4. Patch auto-interactions to use `extractJsonFromLlm`

  **What to do**:
  - RED: Add test case for markdown-wrapped tone analysis response
  - GREEN: In `src/features/auto-interactions/index.ts`:
    - Import `extractJsonFromLlm` from `../../infra/llm/extract-json.ts`
    - Line 67: Change `return JSON.parse(response) as ToneProfile` to `return JSON.parse(extractJsonFromLlm(response)) as ToneProfile`
  - REFACTOR: Verify existing tests still pass
  - Run auto-interactions tests

  **Must NOT do**:
  - Do NOT change the fallback ToneProfile default values
  - Do NOT modify the tone analysis prompt

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single import + one-line change
  - **Skills**: `[]`

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 2, 3, 5)
  - **Blocks**: None
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/features/auto-interactions/index.ts:66-76` — Current try-catch JSON parsing. Line 67 is the exact line.
  - `src/infra/llm/extract-json.ts` — The utility created in Task 1.

  **Acceptance Criteria**:
  - [ ] Import added: `extractJsonFromLlm`
  - [ ] Line 67 changed to use `extractJsonFromLlm(response)`
  - [ ] New test case for markdown-wrapped tone analysis
  - [ ] Auto-interactions tests → PASS (0 failures)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Auto-interactions handles markdown-wrapped JSON
    Tool: Bash (bun test)
    Preconditions: Task 1 complete
    Steps:
      1. Run: bun test src/features/auto-interactions/
      2. Assert: Exit code 0
      3. Assert: All tests pass
    Expected Result: Zero failures
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with 2, 3, 5)
  - Message: `fix(auto-interactions): handle markdown-wrapped LLM JSON responses`
  - Files: `src/features/auto-interactions/index.ts`, auto-interactions test file
  - Pre-commit: `bun test src/features/auto-interactions/`

---

- [ ] 5. Patch intent-labeling to use `extractJsonFromLlm`

  **What to do**:
  - RED: Add test case for markdown-wrapped intent labeling response
  - GREEN: In `src/features/intent-labeling/index.ts`:
    - Import `extractJsonFromLlm` from `../../infra/llm/extract-json.ts`
    - Line 104: Change `const parsed = JSON.parse(response) as unknown` to `const parsed = JSON.parse(extractJsonFromLlm(response)) as unknown`
  - REFACTOR: Verify existing tests still pass
  - Run intent-labeling tests

  **Must NOT do**:
  - Do NOT change the intent validation logic (the flatMap + type checks below line 104)
  - Do NOT modify the intent labeling prompt

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single import + one-line change
  - **Skills**: `[]`

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Tasks 2, 3, 4)
  - **Blocks**: None
  - **Blocked By**: Task 1

  **References**:

  **Pattern References**:
  - `src/features/intent-labeling/index.ts:104-107` — Current JSON parsing. Line 104 is the exact line.
  - `src/features/intent-labeling/intent-labeling.test.ts` — Existing test file.
  - `src/infra/llm/extract-json.ts` — The utility created in Task 1.

  **Acceptance Criteria**:
  - [ ] Import added: `extractJsonFromLlm`
  - [ ] Line 104 changed to use `extractJsonFromLlm(response)`
  - [ ] New test case for markdown-wrapped intent response
  - [ ] Intent-labeling tests → PASS (0 failures)

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Intent-labeling handles markdown-wrapped JSON
    Tool: Bash (bun test)
    Preconditions: Task 1 complete
    Steps:
      1. Run: bun test src/features/intent-labeling/
      2. Assert: Exit code 0
      3. Assert: All tests pass
    Expected Result: Zero failures
    Evidence: Terminal output captured
  ```

  **Commit**: YES (groups with 2, 3, 4)
  - Message: `fix(intent-labeling): handle markdown-wrapped LLM JSON responses`
  - Files: `src/features/intent-labeling/index.ts`, intent-labeling test file
  - Pre-commit: `bun test src/features/intent-labeling/`

---

## Commit Strategy

| After Task | Message | Files | Verification |
|------------|---------|-------|--------------|
| 1 | `feat(llm): add extractJsonFromLlm utility for markdown fence stripping` | `src/infra/llm/extract-json.ts`, `src/infra/llm/extract-json.test.ts` | `bun test src/infra/llm/extract-json.test.ts` |
| 2-5 | `fix: handle markdown-wrapped LLM JSON responses across all features` | All 4 feature index.ts + test files | `bun test src/features/` |

---

## Success Criteria

### Verification Commands
```bash
bun test src/infra/llm/extract-json.test.ts    # Utility tests pass
bun test src/features/predictive-preload/       # Predictive preload tests pass
bun test src/features/web-summaries/            # Web summaries tests pass
bun test src/features/auto-interactions/        # Auto-interactions tests pass
bun test src/features/intent-labeling/          # Intent-labeling tests pass
```

### Final Checklist
- [ ] Shared utility exists at `src/infra/llm/extract-json.ts`
- [ ] All 4 features import and use `extractJsonFromLlm`
- [ ] Both clean JSON and markdown-wrapped JSON parse correctly in all features
- [ ] All existing tests pass (zero regressions)
- [ ] New test cases cover markdown-wrapped responses in each feature
- [ ] No external dependencies added
- [ ] LLM client (`src/infra/llm/client.ts`) NOT modified
- [ ] LLM system prompts NOT modified
