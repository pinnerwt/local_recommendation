## Why

Grey pending badges and red low-relevance badges fill link-heavy pages with visual noise, making the feature distracting instead of helpful. The scoring pipeline also performs an unnecessary normalization from [-1, 1] to [0, 1] that obscures the raw cosine similarity signal. Users should only see badges for genuinely relevant links.

## What Changes

- **BREAKING**: Remove score normalization (`(raw + 1) / 2`) from the scoring pipeline — raw [-1, 1] scores flow through directly
- **BREAKING**: Remove grey (pending) and red (low-relevance) badge colors — badges are no longer injected into the DOM until scoring completes and the score passes the threshold
- Change green threshold to ≥ 0.5 on the raw [-1, 1] scale (stricter than current equivalent of 0.4)
- Change yellow threshold to ≥ 0.2 on the raw [-1, 1] scale, gated behind a new `showYellowBadges` setting (default OFF)
- Replace percentage-based tooltips with qualitative labels ("High relevance", "Moderate relevance")
- Add `showYellowBadges` boolean setting to storage, background handlers, and settings UI

## Capabilities

### New Capabilities
- (none)

### Modified Capabilities
- `intent-labeling`: Remove normalization from scoring requirement, change badge color thresholds to raw [-1, 1] scale, remove grey/red badge states, gate badge DOM injection on score threshold, add showYellowBadges visibility control
- `settings-page`: Add `showYellowBadges` toggle under Feature Toggles section as a sub-option of the intent-labeling feature toggle

## Impact

- `src/features/intent-labeling/badge-logic.ts` — `BadgeColor` type loses `'red' | 'grey'`, `getBadgeColor` returns `null` for below-threshold, `getBadgeTooltip` switches to qualitative labels
- `src/features/intent-labeling/scoring.ts` — One-line removal of normalization on line 103
- `src/features/intent-labeling/index.ts` — Remove upfront badge injection loop, threshold-gate injection in `onProgress` callback, read `showYellowBadges` setting, pass color to `createBadgeElement`
- `src/infra/messaging/contracts.ts` — Add `showYellowBadges: boolean` to `Settings` interface
- `src/infra/storage/settings.ts` — New WXT storage item for `showYellowBadges`
- `src/infra/storage/state-store.ts` — New getter/setter for `showYellowBadges`
- `src/entrypoints/background/handlers.ts` — Update `getSettings`/`updateSettings` handlers
- `src/infra/memory/portability.ts` — Include `showYellowBadges` in backup/restore
- `src/entrypoints/settings/section-config.ts` — Add deps for intent-labeling sub-toggle
- `src/entrypoints/settings/App.tsx` — Add UI toggle under Feature Toggles
- All corresponding test files updated
- No changes to: `score-topics.ts`, `vector-store.ts`, `page-detector.ts`, `local-embedder.ts`, `ScoringDeps` interface, `PendingLinkScore` type
