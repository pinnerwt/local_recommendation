## Context

The intent-labeling feature injects small colored circles (badges) next to links on link-heavy pages. Currently, badges are injected for ALL links upfront as grey dots ("Analyzing relevance..."), then progressively colored as the vector store scores arrive and get normalized from [-1, 1] to [0, 1]. This creates a wall of grey dots that slowly trickle into green/yellow/red — a distracting UX on pages with 30+ links.

The scoring pipeline has three layers: (1) `vector-store.score()` returns raw cosine similarity × weight in [-1, 1], (2) `scoring.ts` normalizes to [0, 1], (3) `badge-logic.ts` maps to colors. The normalization is unnecessary indirection — thresholds can operate directly on raw scores.

The settings infrastructure follows an established pattern: `contracts.ts` defines the `Settings` interface, `settings.ts` defines WXT storage items, `state-store.ts` provides getter/setters, and `handlers.ts` wires them to `getSettings`/`updateSettings` RPC handlers. The `breathingLightEnabled` setting is the exact template for adding `showYellowBadges`.

## Goals / Non-Goals

**Goals:**
- Eliminate visual noise by only showing badges for links that pass a relevance threshold
- Simplify the scoring pipeline by removing the normalization step
- Make yellow badge visibility user-configurable via settings
- Maintain the existing scoring accuracy — only change how results are displayed

**Non-Goals:**
- Optimizing `generateReasons` to skip below-threshold links (would require changing `scoreLinks` internals)
- Adding badge animations or transitions for the deferred injection
- Supporting live setting toggles (page reload required for `showYellowBadges` to take effect)
- Changing the upstream scoring pipeline (`score-topics.ts`, `vector-store.ts`, `local-embedder.ts`)
- Changing `ScoringDeps`, `PendingLinkScore`, or `ScoringProgress` interfaces
- Changing `page-detector.ts` link-heavy detection logic

## Decisions

### 1. `getBadgeColor` returns `null` for below-threshold scores

**Choice**: `getBadgeColor` return type changes to `BadgeColor | null`, where `null` means "do not display a badge".

**Alternative considered**: Keep `getBadgeColor` returning all four colors and filter in `index.ts`. Rejected because it scatters threshold logic across files — the badge-logic module should own the decision of whether a score warrants a badge.

**Implication**: `BADGE_HEX_BY_COLOR[getBadgeColor(score)]` must guard against `null` before map access. The `BADGE_HEX_BY_COLOR` map shrinks to only `green` and `yellow` entries.

### 2. Deferred badge injection (no upfront DOM elements)

**Choice**: Remove the upfront badge creation loop (`index.ts:125-130`). Badges are created and inserted into the DOM only inside the `onProgress` callback, only for items whose score passes the threshold.

**Alternative considered**: Inject badges upfront but hidden (`display:none`), reveal on scoring. Rejected because it still pollutes the DOM with elements that may never be shown, and adds complexity with show/hide logic.

**Implication**: `createBadgeElement` must accept a `color` parameter instead of hardcoding grey. The `badgeByUrl` map is populated lazily in the callback instead of upfront.

### 3. Settings read once at mount time

**Choice**: Read `showYellowBadges` via `sendMessage('getSettings')` once when `mount()` is called, before starting the scoring pipeline. The value is captured in closure scope and used for the lifetime of that page.

**Alternative considered**: Read the setting on every `onProgress` tick. Rejected because it adds unnecessary async overhead per batch, and live-toggling is explicitly a non-goal.

**Implication**: The `mount()` function's async scoring block must await the settings read before calling `scoreLinks`. Since `mount` returns `void`, the existing `void scoreLinks(...)` pattern extends to `void (async () => { ... })()`.

### 4. Qualitative tooltip labels instead of percentages

**Choice**: Tooltips show "High relevance - {reason}" for green (≥ 0.5) and "Moderate relevance - {reason}" for yellow (≥ 0.2), instead of "Relevance: 82% - {reason}".

**Alternative considered**: Re-normalize to percentage just for display (`Math.round(((score + 1) / 2) * 100)`). Rejected because a cosine-similarity-derived percentage is misleading — "64%" implies a specific meaning to users that doesn't match reality.

**Implication**: `getBadgeTooltip` still accepts the numeric score (for threshold classification) but no longer formats it as a percentage. The `score` parameter determines which qualitative label to use.

### 5. `showYellowBadges` follows the `breathingLightEnabled` pattern exactly

**Choice**: Add the setting using the identical pattern: `contracts.ts` interface field → `settings.ts` WXT storage item → `state-store.ts` getter/setter → `handlers.ts` getSettings/updateSettings → `portability.ts` backup/restore.

**Alternative considered**: Using `FeatureToggles` instead of `Settings`. Rejected because `FeatureToggles` controls top-level feature on/off states, while `showYellowBadges` is a sub-feature display preference within an already-toggled feature.

## Risks / Trade-offs

**[Risk] Cached scores are on the wrong scale after upgrade** → No persistent score cache exists. The cache is an in-memory `Map` in `index.ts:12` that resets on page navigation. No migration needed.

**[Risk] `onProgress` fires with `null`-score items that shouldn't create badges** → The existing `if (item.score === null) continue` guard (line 146-148) already skips these. The new threshold check adds a second filter layer. No risk of null-score badge injection.

**[Risk] All links on a page score below threshold → zero badges** → This is the intended behavior. A page where nothing is relevant should show nothing. No user confusion expected since the badges never appeared in the first place.

**[Trade-off] `generateReasons` still called for below-threshold links** → The LLM generates reasons for all scored links inside `scoreLinks`, including ones that won't display a badge. This wastes some LLM tokens. Accepted because fixing it requires changing `scoreLinks` internals and the `ScoringDeps` interface, which are explicitly out of scope.

**[Trade-off] Page reload required for `showYellowBadges` toggle** → The setting is read once at mount time. Toggling it in settings doesn't affect already-loaded pages. Accepted as reasonable UX — most browser extension settings work this way.
