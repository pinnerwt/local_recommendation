# Intent Labeling: Threshold-Gated Badge Display

## TL;DR

> **Quick Summary**: Remove score normalization and only show relevance badges for high-signal links. Green badges (score ≥ 0.5) always shown; yellow badges (score ≥ 0.2) configurable via settings toggle (default OFF). No more grey pending dots or red low-relevance dots — badges only appear after scoring completes and only if the link passes the threshold.
>
> **Deliverables**:
> - Refactored badge-logic with [-1, 1] raw score thresholds
> - Removed normalization from scoring pipeline
> - Threshold-gated badge injection (no upfront grey dots)
> - `showYellowBadges` setting with settings page toggle
> - Updated test suite (TDD)
>
> **Estimated Effort**: Short
> **Parallel Execution**: YES - 2 waves
> **Critical Path**: Task 1 → Task 3 → Task 4

---

## Context

### Original Request
User observed grey dots filling up pages and found them distracting. The raw score from the vector store is already [-1, 1], but the code unnecessarily normalizes it to [0, 1]. User wants: (1) drop normalization, (2) only show green badges for truly relevant links, (3) optionally show yellow badges via a setting, (4) never show grey/red badges.

### Interview Summary
**Key Discussions**:
- Raw score range is [-1, 1] (cosine similarity × weight, averaged over top-K vectors)
- Normalization `(raw + 1) / 2` in `scoring.ts:103` is unnecessary indirection
- Green threshold: 0.5 on [-1, 1] scale (stricter than current equivalent of 0.4)
- Yellow threshold: 0.2 on [-1, 1] scale, behind settings toggle (default OFF)
- No grey pending badges — don't inject DOM elements until scoring is done and score passes threshold
- No red badges at all

**Research Findings**:
- `getBadgeColor` and `getBadgeTooltip` are ONLY consumed in `index.ts:159-160` and test files — safe to change signatures
- In-memory cache only (no persistent score cache to migrate)
- Content script can read settings via `sendMessage('getSettings')` — same pattern used for breathing light
- `breathingLightEnabled` provides exact pattern for adding a new boolean setting

### Metis Review
**Identified Gaps** (addressed):
- `BADGE_HEX_BY_COLOR[getBadgeColor(score)]` will crash if `getBadgeColor` returns null → addressed by null-check before map access
- `createBadgeElement` hardcodes grey background → now receives color parameter
- `generateReasons` still called for all links including below-threshold → flagged but intentionally out of scope
- Tooltip `Math.round(score * 100)` meaningless for [-1, 1] → changed to qualitative labels
- Settings toggle placement → under Feature Toggles section as sub-option of intent-labeling

---

## Work Objectives

### Core Objective
Remove unnecessary score normalization and eliminate visual noise by only rendering badges for links that pass a relevance threshold.

### Concrete Deliverables
- `badge-logic.ts`: New thresholds on [-1, 1], returns `null` for below-threshold, qualitative tooltips
- `scoring.ts:103`: Raw score passthrough (remove normalization)
- `index.ts`: Threshold-gated badge injection in `onProgress` callback, reads `showYellowBadges` setting
- `settings.ts` + `contracts.ts` + `state-store.ts` + `handlers.ts`: `showYellowBadges` boolean setting
- `section-config.ts` + Settings `App.tsx`: Toggle in Feature Toggles section
- All test files updated with TDD approach

### Definition of Done
- [ ] `bun test src/features/intent-labeling/` → all pass
- [ ] `bun test src/entrypoints/settings/` → all pass
- [ ] `bun test src/infra/storage/` → all pass
- [ ] `bun test src/infra/messaging/` → all pass
- [ ] No badges appear on page load (no grey dots)
- [ ] Only green badges for score ≥ 0.5
- [ ] Yellow badges appear only when `showYellowBadges` enabled AND score ≥ 0.2
- [ ] Scores below 0.2 never produce a badge

### Must Have
- Raw [-1, 1] scores throughout the pipeline (no normalization)
- Green threshold: ≥ 0.5
- Yellow threshold: ≥ 0.2 (configurable toggle, default OFF)
- No badge DOM injection until score computed and passes threshold
- TDD — tests written/updated before implementation

### Must NOT Have (Guardrails)
- **DO NOT** touch `score-topics.ts`, `vector-store.ts`, or the embed pipeline — upstream scoring is correct
- **DO NOT** touch `page-detector.ts` — link-heavy detection is unrelated
- **DO NOT** change `ScoringDeps` interface or `scoreLinks` internal batch/cache logic
- **DO NOT** optimize `generateReasons` to skip below-threshold links (out of scope)
- **DO NOT** add badge animations or transitions for deferred injection
- **DO NOT** handle live setting toggle (user reloads page for changes to take effect)
- **DO NOT** change `PendingLinkScore` type or `ScoringProgress` interface

---

## Verification Strategy

> **UNIVERSAL RULE: ZERO HUMAN INTERVENTION**
>
> ALL tasks are verified by running commands. No manual browser testing.

### Test Decision
- **Infrastructure exists**: YES (`bun test`)
- **Automated tests**: TDD (RED-GREEN-REFACTOR)
- **Framework**: `bun test` (co-located `*.test.ts`)

### Agent-Executed QA Scenarios (MANDATORY — ALL tasks)

Every task includes both TDD unit tests AND command-based verification.

**Verification Tool by Deliverable Type:**

| Type | Tool | How Agent Verifies |
|------|------|-------------------|
| Badge logic | Bash (bun test) | Run test file, assert pass count |
| Settings storage | Bash (bun test) | Run storage test, assert pass |
| Settings UI | Playwright | Open settings page, toggle, verify DOM |

---

## Execution Strategy

### Parallel Execution Waves

```
Wave 1 (Start Immediately):
├── Task 1: badge-logic.ts refactor (thresholds + types)
└── Task 2: Settings infrastructure (storage + contracts + handler)

Wave 2 (After Wave 1):
├── Task 3: scoring.ts + index.ts refactor (depends: 1, 2)
└── Task 4: Settings UI toggle (depends: 2)

Wave 3 (After Wave 2):
└── Task 5: mount.test.ts rewrite + integration verification (depends: 3)
```

### Dependency Matrix

| Task | Depends On | Blocks | Can Parallelize With |
|------|------------|--------|---------------------|
| 1 | None | 3 | 2 |
| 2 | None | 3, 4 | 1 |
| 3 | 1, 2 | 5 | 4 |
| 4 | 2 | None | 3 |
| 5 | 3 | None | None (final) |

### Agent Dispatch Summary

| Wave | Tasks | Recommended Agents |
|------|-------|-------------------|
| 1 | 1, 2 | task(category="quick") — small scoped changes |
| 2 | 3, 4 | task(category="quick") for 4, task(category="unspecified-low") for 3 |
| 3 | 5 | task(category="unspecified-low") — test rewrite with multiple assertions |

---

## TODOs

- [ ] 1. Refactor badge-logic.ts: new thresholds, null return, qualitative tooltip

  **What to do**:

  **RED (tests first)**:
  - Update `intent-labeling.test.ts` `describe('badge logic')` block (lines 38-71):
    - `getBadgeColor(0.5)` → `'green'`
    - `getBadgeColor(0.8)` → `'green'`
    - `getBadgeColor(0.2)` → `'yellow'`
    - `getBadgeColor(0.49)` → `'yellow'`
    - `getBadgeColor(0.19)` → `null`
    - `getBadgeColor(-0.5)` → `null`
    - `getBadgeColor(0)` → `null`
    - `getBadgeColor(null)` → `null`
  - Update tooltip test: `getBadgeTooltip(0.64, 'Matches context')` → `'High relevance - Matches context'` (for score ≥ 0.5) or `'Moderate relevance - ...'` (for score ≥ 0.2)
  - Run: `bun test src/features/intent-labeling/intent-labeling.test.ts` → expect FAIL

  **GREEN (implementation)**:
  - Change `BadgeColor` type to `'green' | 'yellow'` (remove `'red' | 'grey'`)
  - Change `getBadgeColor` return type to `BadgeColor | null`
  - Thresholds: `score >= 0.5` → `'green'`, `score >= 0.2` → `'yellow'`, else → `null`
  - `null` input → `null` return
  - Change `getBadgeTooltip` to use qualitative labels:
    - score ≥ 0.5: `'High relevance - ${reason}'`
    - score ≥ 0.2: `'Moderate relevance - ${reason}'`
  - Run: `bun test src/features/intent-labeling/intent-labeling.test.ts` → expect PASS

  **Must NOT do**:
  - Do not change scoring.ts, index.ts, or any other file in this task
  - Do not remove the `getBadgeTooltip` score parameter — keep it for threshold classification

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Single-file logic change with straightforward test updates
  - **Skills**: []
    - No special skills needed — pure TypeScript logic

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 2)
  - **Blocks**: Task 3
  - **Blocked By**: None

  **References**:

  **Pattern References**:
  - `src/features/intent-labeling/badge-logic.ts` (entire file, 23 lines) — the file being changed. Current `getBadgeColor` function on lines 3-17, `getBadgeTooltip` on lines 19-22.

  **Test References**:
  - `src/features/intent-labeling/intent-labeling.test.ts:38-71` — `describe('badge logic')` block with all current threshold test cases. Each assertion needs updating.

  **Acceptance Criteria**:

  - [ ] `bun test src/features/intent-labeling/intent-labeling.test.ts` → PASS (badge logic tests)
  - [ ] `BadgeColor` type is `'green' | 'yellow'` (no red, no grey)
  - [ ] `getBadgeColor` returns `null` for scores below 0.2 and for `null` input
  - [ ] `getBadgeTooltip` returns qualitative labels, not percentage

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Badge logic tests pass with new thresholds
    Tool: Bash (bun test)
    Preconditions: None
    Steps:
      1. Run: bun test src/features/intent-labeling/intent-labeling.test.ts
      2. Assert: exit code 0
      3. Assert: stdout contains "badge logic" describe block passing
      4. Assert: all green/yellow/null threshold tests pass
    Expected Result: All badge logic tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `refactor(intent-labeling): update badge thresholds to raw [-1,1] scale with null for below-threshold`
  - Files: `src/features/intent-labeling/badge-logic.ts`, `src/features/intent-labeling/intent-labeling.test.ts`
  - Pre-commit: `bun test src/features/intent-labeling/intent-labeling.test.ts`

---

- [ ] 2. Add `showYellowBadges` setting to storage, contracts, and handlers

  **What to do**:

  **RED (tests first)**:
  - In `src/infra/storage/storage.test.ts`: add test `it('showYellowBadges is defined for local storage')` following exact pattern of `breathingLightEnabled` test (line 48-50)
  - In `src/infra/messaging/messaging.test.ts`: add `showYellowBadges: false` to the Settings interface assertion
  - Run: `bun test src/infra/storage/storage.test.ts src/infra/messaging/messaging.test.ts` → expect FAIL

  **GREEN (implementation)**:
  - `src/infra/messaging/contracts.ts:12-16`: Add `showYellowBadges: boolean` to `Settings` interface
  - `src/infra/storage/settings.ts`: Add storage item following `breathingLightEnabled` pattern (lines 63-66):
    ```
    export const showYellowBadges = storage.defineItem<boolean>(
      'local:showYellowBadges',
      { fallback: false },
    );
    ```
  - `src/infra/storage/state-store.ts`: Add getter/setter following `isBreathingLightEnabled`/`setBreathingLightEnabled` pattern (lines 164-170):
    ```
    export async function isShowYellowBadges(): Promise<boolean> { ... }
    export async function setShowYellowBadges(enabled: boolean): Promise<void> { ... }
    ```
  - `src/entrypoints/background/handlers.ts:664-679`: Update `getSettings` handler to include `showYellowBadges`, update `updateSettings` to handle it. Follow exact pattern of `breathingLightEnabled` on lines 667-678.
  - `src/infra/memory/portability.ts`: Add `showYellowBadges` to import/export following `breathingLightEnabled` pattern
  - Run: `bun test src/infra/storage/storage.test.ts src/infra/messaging/messaging.test.ts` → expect PASS

  **Must NOT do**:
  - Do not touch the settings UI (that's Task 4)
  - Do not touch intent-labeling feature files
  - Do not add watchers for this setting

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Adding a boolean setting following an established pattern across 5 files
  - **Skills**: []
    - No special skills needed

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 1 (with Task 1)
  - **Blocks**: Tasks 3, 4
  - **Blocked By**: None

  **References**:

  **Pattern References** (CRITICAL — follow these exactly):
  - `src/infra/messaging/contracts.ts:12-16` — `Settings` interface. Add `showYellowBadges: boolean` here.
  - `src/infra/storage/settings.ts:63-66` — `breathingLightEnabled` storage item. Clone this pattern for `showYellowBadges`.
  - `src/infra/storage/state-store.ts:164-170` — `isBreathingLightEnabled()`/`setBreathingLightEnabled()` getter/setter. Clone for new setting.
  - `src/entrypoints/background/handlers.ts:664-679` — `getSettings`/`updateSettings` handlers. Add `showYellowBadges` following `breathingLightEnabled` pattern on lines 667, 676-678.
  - `src/infra/memory/portability.ts:25,75,105` — Import/export pattern for settings backup. Add `showYellowBadges` to imports and snapshot logic.

  **Test References**:
  - `src/infra/storage/storage.test.ts:48-50` — `breathingLightEnabled` storage test. Clone for `showYellowBadges`.
  - `src/infra/messaging/messaging.test.ts:22-23` — Settings interface shape assertion. Add new field.

  **Acceptance Criteria**:

  - [ ] `bun test src/infra/storage/storage.test.ts` → PASS
  - [ ] `bun test src/infra/messaging/messaging.test.ts` → PASS
  - [ ] `Settings` interface includes `showYellowBadges: boolean`
  - [ ] `getSettings` handler returns `showYellowBadges` field
  - [ ] `updateSettings` handler persists `showYellowBadges` changes
  - [ ] Default value is `false`

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Settings infrastructure tests pass
    Tool: Bash (bun test)
    Preconditions: None
    Steps:
      1. Run: bun test src/infra/storage/storage.test.ts
      2. Assert: exit code 0
      3. Run: bun test src/infra/messaging/messaging.test.ts
      4. Assert: exit code 0
    Expected Result: All storage and messaging tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `feat(settings): add showYellowBadges boolean setting (default false)`
  - Files: `src/infra/messaging/contracts.ts`, `src/infra/storage/settings.ts`, `src/infra/storage/state-store.ts`, `src/entrypoints/background/handlers.ts`, `src/infra/memory/portability.ts`, `src/infra/storage/storage.test.ts`, `src/infra/messaging/messaging.test.ts`
  - Pre-commit: `bun test src/infra/storage/storage.test.ts src/infra/messaging/messaging.test.ts`

---

- [ ] 3. Remove normalization in scoring.ts + refactor index.ts for threshold-gated badge injection

  **What to do**:

  **RED (tests first)**:
  - In `intent-labeling.test.ts` `describe('batched scoring')`:
    - Line 126-128: Change `cachePut` expectation from `0.6` to `0.2` (raw score, no normalization: mock returns `0.2`, result should be `0.2` not `(0.2+1)/2=0.6`)
    - Line 109: Change cached score expectation to verify raw score passthrough
  - In `intent-labeling.test.ts` `describe('intent labeling prompt context')`:
    - Lines 292-331: The markdown-fenced JSON test. Mock returns raw `0.7` for first 4, `-0.1` for rest. Without normalization: `0.7 >= 0.5` → green (4 badges), `-0.1 < 0.2` → no badge. Update expected green count to 4, yellow count to 0 (since `showYellowBadges` defaults to false, and `-0.1 < 0.2` anyway).
  - Run: `bun test src/features/intent-labeling/intent-labeling.test.ts` → expect FAIL

  **GREEN (implementation)**:
  - `scoring.ts:103`: Change `const normalized = (raw + 1) / 2;` to just use `raw` directly:
    ```typescript
    scored.push({ url: link.url, text: link.text, score: raw });
    ```
  - `index.ts`:
    - Remove `BADGE_HEX_BY_COLOR` entries for `red` and `grey`. Keep only `green` and `yellow`. Update type to `Record<'green' | 'yellow', string>`.
    - Remove the upfront badge injection loop (lines 125-130 where `createBadgeElement` + `insertBefore` runs for ALL anchors)
    - Keep `linkElementByUrl` map (needed to find anchor elements)
    - Remove `badgeByUrl` map initialization from the upfront loop
    - At the top of `mount()`, read the setting: `const settings = await sendMessage('getSettings');` and extract `showYellowBadges`. Wrap the scoring call inside an async IIFE since `mount` returns `void`.
    - In the `onProgress` callback (lines 144-162): For each `item` with non-null score:
      1. Call `getBadgeColor(item.score)` → get `'green' | 'yellow' | null`
      2. If `null` → skip (no badge)
      3. If `'yellow'` and `!settings.showYellowBadges` → skip
      4. Otherwise: check if badge already exists in `badgeByUrl` for this URL. If not, create badge element with correct color and insert into DOM. If exists, update color/tooltip.
    - Update `createBadgeElement` to accept a `color: string` parameter instead of hardcoding grey. Set `background:${color}` in cssText.
  - Run: `bun test src/features/intent-labeling/intent-labeling.test.ts` → expect PASS

  **Must NOT do**:
  - Do not change `ScoringDeps` interface
  - Do not change `scoreLinks` batch logic or progress reporting
  - Do not skip `generateReasons` for below-threshold links
  - Do not handle live setting toggle (page reload required)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Multi-file change with logic restructuring, but well-scoped
  - **Skills**: []
    - No special skills needed

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 2 (sequential dependency on Tasks 1, 2)
  - **Blocks**: Task 5
  - **Blocked By**: Task 1 (badge-logic types), Task 2 (showYellowBadges setting)

  **References**:

  **Pattern References**:
  - `src/features/intent-labeling/scoring.ts:100-105` — The normalization line to remove. Line 103: `const normalized = (raw + 1) / 2;`
  - `src/features/intent-labeling/index.ts:15-20` — `BADGE_HEX_BY_COLOR` map. Remove `red`/`grey` entries.
  - `src/features/intent-labeling/index.ts:125-130` — Upfront badge injection loop to REMOVE entirely.
  - `src/features/intent-labeling/index.ts:144-162` — `onProgress` callback to RESTRUCTURE with threshold gating.
  - `src/features/intent-labeling/index.ts:28-35` — `createBadgeElement` to modify (accept color parameter).
  - `src/features/intent-labeling/index.ts:132-136` — `deps.scoreText` pattern showing how `sendMessage` is called from content script. Use same pattern for `sendMessage('getSettings')`.

  **API/Type References**:
  - `src/features/intent-labeling/badge-logic.ts` — Updated `getBadgeColor` returning `BadgeColor | null` (from Task 1)
  - `src/infra/messaging/contracts.ts:12-16` — Updated `Settings` interface with `showYellowBadges` (from Task 2)

  **Test References**:
  - `src/features/intent-labeling/intent-labeling.test.ts:118-133` — `cachePut` assertion with normalized score `0.6` → needs to become `0.2`
  - `src/features/intent-labeling/intent-labeling.test.ts:292-331` — Markdown JSON test with green/yellow badge counts

  **Acceptance Criteria**:

  - [ ] `bun test src/features/intent-labeling/intent-labeling.test.ts` → PASS
  - [ ] `scoring.ts` no longer contains `(raw + 1) / 2`
  - [ ] `index.ts` does not inject any badge elements before scoring
  - [ ] `BADGE_HEX_BY_COLOR` only has `green` and `yellow` entries
  - [ ] `createBadgeElement` accepts a color parameter

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Scoring and integration tests pass with raw scores
    Tool: Bash (bun test)
    Preconditions: Tasks 1 and 2 completed
    Steps:
      1. Run: bun test src/features/intent-labeling/intent-labeling.test.ts
      2. Assert: exit code 0
      3. Assert: cachePut called with raw score 0.2 (not 0.6)
      4. Assert: badge counts match threshold expectations
    Expected Result: All scoring and integration tests pass
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `refactor(intent-labeling): remove normalization, inject badges only above threshold`
  - Files: `src/features/intent-labeling/scoring.ts`, `src/features/intent-labeling/index.ts`, `src/features/intent-labeling/intent-labeling.test.ts`
  - Pre-commit: `bun test src/features/intent-labeling/intent-labeling.test.ts`

---

- [ ] 4. Add showYellowBadges toggle to settings UI

  **What to do**:

  **RED (tests first)**:
  - In `src/entrypoints/settings/options-page.test.ts`: Add test that `section-config` for `intent-labeling` section returns deps with `loadShowYellow` and `saveShowYellow` functions that call `getSettings` and `updateSettings` respectively.
  - Run: `bun test src/entrypoints/settings/options-page.test.ts` → expect FAIL

  **GREEN (implementation)**:
  - `src/entrypoints/settings/section-config.ts`: Add a case for intent-labeling section deps (or extend existing) that provides:
    ```typescript
    loadShowYellow: async () => {
      const s = await send('getSettings');
      return s.showYellowBadges;
    },
    saveShowYellow: async (enabled: boolean) => {
      await send('updateSettings', { showYellowBadges: enabled });
    },
    ```
    Follow the `breathing-light` case pattern (lines 131-140).
  - `src/entrypoints/settings/App.tsx`: In the Feature Toggles section, add a sub-toggle under "Intent Labeling" for "Show moderate relevance badges". Use a checkbox/toggle following existing toggle patterns in the file. Only show this sub-toggle when `intent-labeling` feature toggle is enabled.
  - Run: `bun test src/entrypoints/settings/options-page.test.ts` → expect PASS

  **Must NOT do**:
  - Do not create a new settings section — add under existing Feature Toggles
  - Do not add complex UI — just a simple checkbox toggle
  - Do not add yellow badge preview or color pickers

  **Recommended Agent Profile**:
  - **Category**: `quick`
    - Reason: Adding one toggle following established UI patterns
  - **Skills**: [`frontend-ui-ux`]
    - `frontend-ui-ux`: Settings page React component modification

  **Parallelization**:
  - **Can Run In Parallel**: YES
  - **Parallel Group**: Wave 2 (with Task 3)
  - **Blocks**: None
  - **Blocked By**: Task 2 (settings storage must exist)

  **References**:

  **Pattern References**:
  - `src/entrypoints/settings/section-config.ts:131-140` — `breathing-light` case returning `loadColor`/`saveColor` deps. Clone this pattern for intent-labeling `loadShowYellow`/`saveShowYellow`.
  - `src/entrypoints/settings/App.tsx` — Settings page component. Find the Feature Toggles section and add sub-toggle under intent-labeling. Follow the toggle pattern used for other boolean settings.

  **Test References**:
  - `src/entrypoints/settings/options-page.test.ts:149-163` — Tests for `llm-config` deps that call `getSettings`/`updateSettings`. Follow this pattern for the new `showYellowBadges` deps.

  **Acceptance Criteria**:

  - [ ] `bun test src/entrypoints/settings/options-page.test.ts` → PASS
  - [ ] Toggle visible in settings page under Feature Toggles → Intent Labeling
  - [ ] Toggle calls `updateSettings({ showYellowBadges: true/false })`
  - [ ] Toggle only visible when intent-labeling feature is enabled

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Settings toggle renders and persists
    Tool: Playwright (playwright skill)
    Preconditions: Extension loaded, settings page accessible
    Steps:
      1. Navigate to extension settings page (chrome-extension://[id]/entrypoints/settings/index.html)
      2. Find Feature Toggles section
      3. Ensure intent-labeling toggle is enabled
      4. Locate "Show moderate relevance badges" sub-toggle
      5. Assert: sub-toggle exists and is unchecked (default OFF)
      6. Click sub-toggle
      7. Assert: sub-toggle is now checked
      8. Screenshot: .sisyphus/evidence/task-4-yellow-toggle.png
    Expected Result: Toggle renders, defaults to OFF, can be toggled ON
    Evidence: .sisyphus/evidence/task-4-yellow-toggle.png

  Scenario: Sub-toggle hidden when intent-labeling disabled
    Tool: Playwright (playwright skill)
    Preconditions: Settings page open
    Steps:
      1. Disable intent-labeling feature toggle
      2. Assert: "Show moderate relevance badges" sub-toggle is NOT visible
      3. Screenshot: .sisyphus/evidence/task-4-toggle-hidden.png
    Expected Result: Sub-toggle hidden when parent feature disabled
    Evidence: .sisyphus/evidence/task-4-toggle-hidden.png
  ```

  **Commit**: YES (groups with Task 3)
  - Message: `feat(settings): add showYellowBadges toggle in Feature Toggles section`
  - Files: `src/entrypoints/settings/section-config.ts`, `src/entrypoints/settings/App.tsx`, `src/entrypoints/settings/options-page.test.ts`
  - Pre-commit: `bun test src/entrypoints/settings/options-page.test.ts`

---

- [ ] 5. Rewrite mount.test.ts for threshold-gated behavior

  **What to do**:

  **RED → GREEN (rewrite tests to match new behavior)**:

  Tests to **remove or rewrite**:
  - `'initial badges are grey with analyzing tooltip'` (lines 74-83) → DELETE. No initial badges exist anymore.
  - `'onProgress updates badge colors for green/yellow/red scores'` (lines 85-115) → REWRITE. Raw scores `0.82, 0.04, -0.58`:
    - `0.82` ≥ 0.5 → green badge injected
    - `0.04` < 0.2 → NO badge
    - `-0.58` < 0.2 → NO badge
    - Assert only 1 badge exists (for `main-1`), color is `#22c55e`
  - `'badge tooltip shows relevance percentage and reason'` (lines 117-136) → REWRITE. Raw `0.64` ≥ 0.5 → green. Tooltip: `'High relevance - Matches active project tasks'` (not `'Relevance: 82% - ...'`)

  Tests to **add**:
  - `'no badges injected before scoring completes'`: Mount with 12 links, immediately check `querySelectorAll('[data-intent-badge]').length === 0`
  - `'only green badges when showYellowBadges is false'`: Mock `getSettings` returning `{ showYellowBadges: false }`. Scores: 0.6 (green), 0.3 (yellow, but hidden), -0.5 (none). Assert 1 badge.
  - `'green and yellow badges when showYellowBadges is true'`: Mock `getSettings` returning `{ showYellowBadges: true }`. Scores: 0.6 (green), 0.3 (yellow, shown), -0.5 (none). Assert 2 badges — one green (#22c55e), one yellow (#eab308).
  - `'no badge for score below 0.2 regardless of settings'`: Score `-0.1`, both settings states → 0 badges.

  Tests that **stay as-is** (verify still pass):
  - `'mount() injects badges on pages with more than 10 main-content links'` → This test may need adjustment since badges are no longer injected immediately. It should assert that after async scoring completes, badges appear only for above-threshold links.
  - `'mount() does not inject badges on pages with 10 or fewer main-content links'` → Still valid (page-detector unchanged)
  - `'unmount() removes all injected badges'` → Still valid
  - `'excludes non-main-content links from badge injection'` → Needs adjustment for threshold-gated injection

  Run: `bun test src/features/intent-labeling/mount.test.ts` → PASS

  **Must NOT do**:
  - Do not change any implementation files in this task — tests only
  - Do not test settings UI behavior (that's Task 4)

  **Recommended Agent Profile**:
  - **Category**: `unspecified-low`
    - Reason: Significant test rewrite requiring understanding of new behavior
  - **Skills**: []
    - No special skills needed

  **Parallelization**:
  - **Can Run In Parallel**: NO
  - **Parallel Group**: Wave 3 (final)
  - **Blocks**: None
  - **Blocked By**: Task 3 (implementation must be complete for tests to pass)

  **References**:

  **Pattern References**:
  - `src/features/intent-labeling/mount.test.ts` (entire file, 162 lines) — The file being rewritten. Key tests on lines 57-63, 74-83, 85-115, 117-136, 138-160.
  - `src/features/intent-labeling/index.ts` — Updated implementation (from Task 3) that these tests verify.

  **Test References**:
  - `src/features/intent-labeling/mount.test.ts:5-8` — `sendMessageMock` setup. Must now also mock `getSettings` returning `{ showYellowBadges: false, ... }`.
  - `src/features/intent-labeling/mount.test.ts:42-44` — `flushAsyncWork()` helper. Reuse for waiting on async scoring.

  **Acceptance Criteria**:

  - [ ] `bun test src/features/intent-labeling/mount.test.ts` → PASS (all tests)
  - [ ] No test asserts grey or red badge colors
  - [ ] At least one test verifies `showYellowBadges=false` hides yellow badges
  - [ ] At least one test verifies `showYellowBadges=true` shows yellow badges
  - [ ] At least one test verifies zero badges before scoring completes
  - [ ] Full suite: `bun test src/features/intent-labeling/` → ALL PASS

  **Agent-Executed QA Scenarios:**

  ```
  Scenario: Complete intent-labeling test suite passes
    Tool: Bash (bun test)
    Preconditions: Tasks 1-4 completed
    Steps:
      1. Run: bun test src/features/intent-labeling/
      2. Assert: exit code 0
      3. Assert: 0 failures
      4. Assert: mount.test.ts tests all pass
      5. Assert: intent-labeling.test.ts tests all pass
    Expected Result: Full test suite green
    Evidence: Terminal output captured

  Scenario: Full project test suite unbroken
    Tool: Bash (bun test)
    Preconditions: All tasks completed
    Steps:
      1. Run: bun test src/infra/messaging/ src/infra/storage/ src/entrypoints/settings/ src/features/intent-labeling/
      2. Assert: exit code 0
      3. Assert: 0 failures across all test suites
    Expected Result: No regressions in related modules
    Evidence: Terminal output captured
  ```

  **Commit**: YES
  - Message: `test(intent-labeling): rewrite mount tests for threshold-gated badge injection`
  - Files: `src/features/intent-labeling/mount.test.ts`
  - Pre-commit: `bun test src/features/intent-labeling/`

---

## Commit Strategy

| After Task | Message | Files | Verification |
|------------|---------|-------|--------------|
| 1 | `refactor(intent-labeling): update badge thresholds to raw [-1,1] scale with null for below-threshold` | badge-logic.ts, intent-labeling.test.ts | `bun test src/features/intent-labeling/intent-labeling.test.ts` |
| 2 | `feat(settings): add showYellowBadges boolean setting (default false)` | contracts.ts, settings.ts, state-store.ts, handlers.ts, portability.ts, storage.test.ts, messaging.test.ts | `bun test src/infra/storage/storage.test.ts src/infra/messaging/messaging.test.ts` |
| 3 | `refactor(intent-labeling): remove normalization, inject badges only above threshold` | scoring.ts, index.ts, intent-labeling.test.ts | `bun test src/features/intent-labeling/intent-labeling.test.ts` |
| 4 | `feat(settings): add showYellowBadges toggle in Feature Toggles section` | section-config.ts, App.tsx, options-page.test.ts | `bun test src/entrypoints/settings/options-page.test.ts` |
| 5 | `test(intent-labeling): rewrite mount tests for threshold-gated badge injection` | mount.test.ts | `bun test src/features/intent-labeling/` |

---

## Success Criteria

### Verification Commands
```bash
bun test src/features/intent-labeling/  # All intent-labeling tests pass
bun test src/infra/storage/storage.test.ts  # Storage tests pass
bun test src/infra/messaging/messaging.test.ts  # Messaging contract tests pass
bun test src/entrypoints/settings/options-page.test.ts  # Settings UI tests pass
```

### Final Checklist
- [ ] Raw [-1, 1] scores flow through pipeline (no normalization)
- [ ] Green badges only for score ≥ 0.5
- [ ] Yellow badges only for score ≥ 0.2 AND `showYellowBadges` enabled
- [ ] No grey or red badges anywhere
- [ ] No badges injected before scoring completes
- [ ] `showYellowBadges` toggle in settings (default OFF)
- [ ] All tests pass across all affected modules
- [ ] No changes to score-topics.ts, vector-store.ts, page-detector.ts, or embed pipeline
