## Why

The extension currently steals the user's focus in three places: temporal routine tab creation, predictive preload navigation, and discovery feed card clicks. This violates the core UX principle that the extension must never disrupt what the user is currently doing — new tabs and navigations should happen in the background. Additionally, the discovery feed feature module (`discovery-feed/index.ts`) is a stub that only dispatches events instead of properly integrating with the feature registry lifecycle.

## What Changes

- **Temporal Routines**: `chrome.tabs.create({ url })` must pass `active: false` so pre-opened workspace tabs don't steal focus from the user's current page.
- **Predictive Pre-load**: Clicking the "Up Next" bubble currently calls `window.location.assign(url)` which replaces the current page. It must instead open the predicted URL in a new background tab via a message to the background script.
- **Discovery Feed**: Clicking a Micro-Insight card currently navigates the New Tab page away via `window.location.href = url`. It must instead open the article in a new background tab.
- **Discovery Feed Module**: The feature module wrapper is a no-op stub (only dispatches custom events). While the New Tab entrypoint handles rendering independently, the module should implement proper mount/unmount so the feature registry lifecycle and toggle work correctly on new-tab pages served via the content script path.
- **Spec Updates**: The predictive-preload and discovery-feed specs currently state "navigate in the current tab" — these specs must be updated to say "open in a new background tab" to align with the no-focus-stealing requirement.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `extension-core`: Add a cross-cutting requirement that the extension SHALL NEVER steal focus from the user's current page. All tabs opened by the extension must use `active: false`. All navigations triggered by extension features must open a new background tab rather than replacing the current page.
- `predictive-preload`: Change "Up Next" bubble navigation from `window.location.assign` (replaces current tab) to opening a new background tab. Update spec scenario accordingly.
- `discovery-feed`: Change card click from `window.location.href` (replaces New Tab) to opening a new background tab. Update spec scenario. Implement proper feature module mount/unmount to replace the event-dispatch stub.
- `temporal-routines`: Clarify that `openTab` dependency must always create tabs with `active: false`. Implementation fix only — the spec already says "in the background" but the implementation doesn't enforce it.

## Impact

- **Files modified**: `src/entrypoints/background/index.ts`, `src/features/predictive-preload/index.ts`, `src/entrypoints/newtab/App.tsx`, `src/features/discovery-feed/index.ts`
- **Tests affected**: Tests for predictive-preload navigation callback, newtab card click handler, temporal routines openTab mock, discovery-feed module mount/unmount
- **Messaging contract**: May need a new `openBackgroundTab` message type (or reuse existing patterns) so content scripts can request background tab creation without direct `chrome.tabs` API access
- **Specs updated**: `predictive-preload/spec.md`, `discovery-feed/spec.md`, `extension-core/spec.md`
- **No breaking changes**: All fixes are internal behavior changes. No API or storage schema changes.
