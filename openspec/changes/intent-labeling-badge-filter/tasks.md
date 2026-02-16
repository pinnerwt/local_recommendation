## 1. Badge Logic Refactor

- [x] 1.1 Update `intent-labeling.test.ts` badge logic tests: change threshold expectations to raw [-1, 1] scale — `getBadgeColor(0.5)` → `'green'`, `getBadgeColor(0.2)` → `'yellow'`, `getBadgeColor(0.19)` → `null`, `getBadgeColor(null)` → `null`; update tooltip test to expect qualitative labels
- [x] 1.2 Change `BadgeColor` type in `badge-logic.ts` to `'green' | 'yellow'` (remove `'red' | 'grey'`), change `getBadgeColor` return type to `BadgeColor | null`, set thresholds: ≥ 0.5 → green, ≥ 0.2 → yellow, else → null
- [x] 1.3 Change `getBadgeTooltip` to return qualitative labels: score ≥ 0.5 → `'High relevance - {reason}'`, score ≥ 0.2 → `'Moderate relevance - {reason}'`
- [x] 1.4 Run `bun test src/features/intent-labeling/intent-labeling.test.ts` — verify badge logic tests pass

## 2. Settings Infrastructure

- [x] 2.1 Add test in `storage.test.ts`: `it('showYellowBadges is defined for local storage')` following `breathingLightEnabled` pattern; add `showYellowBadges: false` to Settings interface assertion in `messaging.test.ts`
- [x] 2.2 Add `showYellowBadges: boolean` to `Settings` interface in `contracts.ts`
- [x] 2.3 Add `showYellowBadges` WXT storage item in `settings.ts` with `fallback: false`, following `breathingLightEnabled` pattern
- [x] 2.4 Add `isShowYellowBadges()` getter and `setShowYellowBadges()` setter in `state-store.ts`, following `isBreathingLightEnabled`/`setBreathingLightEnabled` pattern
- [x] 2.5 Update `getSettings` handler in `handlers.ts` to include `showYellowBadges`; update `updateSettings` handler to persist it
- [x] 2.6 Add `showYellowBadges` to import/export in `portability.ts` following `breathingLightEnabled` pattern
- [x] 2.7 Run `bun test src/infra/storage/storage.test.ts src/infra/messaging/messaging.test.ts` — verify settings tests pass

## 3. Scoring and Badge Injection Refactor

- [x] 3.1 Update `intent-labeling.test.ts` batched scoring tests: change `cachePut` expectation from `0.6` to `0.2` (raw score); update markdown-fenced JSON test badge counts for raw thresholds
- [x] 3.2 Remove normalization in `scoring.ts` line 103: replace `const normalized = (raw + 1) / 2; scored.push({ ..., score: normalized })` with `scored.push({ ..., score: raw })`
- [x] 3.3 In `index.ts`: remove `BADGE_HEX_BY_COLOR` entries for `red` and `grey`, update type to `Record<'green' | 'yellow', string>`
- [x] 3.4 In `index.ts`: remove the upfront badge injection loop (lines 125-130) that creates grey badges for all anchors
- [x] 3.5 In `index.ts`: update `createBadgeElement` to accept a `color: string` parameter instead of hardcoding grey background
- [x] 3.6 In `index.ts`: wrap scoring call in async IIFE, read `showYellowBadges` via `sendMessage('getSettings')` before calling `scoreLinks`
- [x] 3.7 In `index.ts` `onProgress` callback: for each scored item, call `getBadgeColor(score)`, skip if null, skip yellow when `showYellowBadges` is false, otherwise create badge with correct color and insert into DOM
- [x] 3.8 Run `bun test src/features/intent-labeling/intent-labeling.test.ts` — verify scoring and integration tests pass

## 4. Settings UI Toggle

- [x] 4.1 Add test in `options-page.test.ts` for `createSectionDeps('intent-labeling', send)` returning `loadShowYellow` and `saveShowYellow` deps that call `getSettings`/`updateSettings`
- [x] 4.2 Add `intent-labeling` case in `section-config.ts` returning `loadShowYellow` and `saveShowYellow` deps, following `breathing-light` case pattern
- [x] 4.3 Add "Show moderate relevance badges" checkbox in `App.tsx` under Feature Toggles → Intent Labeling, visible only when intent-labeling toggle is enabled
- [x] 4.4 Run `bun test src/entrypoints/settings/options-page.test.ts` — verify settings UI tests pass

## 5. Mount Test Rewrite

- [x] 5.1 Update `sendMessageMock` in `mount.test.ts` to also mock `getSettings` returning `{ showYellowBadges: false, llm: {...}, breathingLightColor: '...', breathingLightEnabled: true }`
- [x] 5.2 Delete test `'initial badges are grey with analyzing tooltip'` — no longer applicable
- [x] 5.3 Rewrite test `'onProgress updates badge colors'`: raw scores 0.82 (green), 0.04 (no badge), -0.58 (no badge) — assert only 1 badge exists with color `#22c55e`
- [x] 5.4 Rewrite tooltip test: raw score 0.64 → green badge with tooltip `'High relevance - Matches active project tasks'`
- [x] 5.5 Add test `'no badges injected before scoring completes'`: mount with 12 links, immediately assert 0 badges
- [x] 5.6 Add test `'only green badges when showYellowBadges is false'`: scores 0.6 (green), 0.3 (hidden yellow), -0.5 (none) — assert 1 badge
- [x] 5.7 Add test `'green and yellow badges when showYellowBadges is true'`: mock setting true, scores 0.6, 0.3, -0.5 — assert 2 badges, one green one yellow
- [x] 5.8 Add test `'no badge for score below 0.2 regardless of settings'`: score -0.1 — assert 0 badges
- [x] 5.9 Adjust existing mount/unmount and exclusion tests for threshold-gated behavior
- [x] 5.10 Run `bun test src/features/intent-labeling/` — verify full intent-labeling test suite passes

## 6. Final Verification

- [x] 6.1 Run `bun test src/infra/messaging/ src/infra/storage/ src/entrypoints/settings/ src/features/intent-labeling/` — verify zero regressions across all affected modules
