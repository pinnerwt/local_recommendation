## Context

The extension has three code paths that steal the user's focus:

1. **Temporal Routines** (`background/index.ts:82`): Calls `chrome.tabs.create({ url })` — the Chrome default for `active` is `true`, so the newly created tab steals focus.
2. **Predictive Pre-load** (`predictive-preload/index.ts:189`): Calls `window.location.assign(url)` when the user clicks the "Up Next" bubble, navigating the current tab away.
3. **Discovery Feed** (`newtab/App.tsx:59`): Calls `window.location.href = item.url` when the user clicks a Micro-Insight card, navigating the New Tab page away.

Additionally, `discovery-feed/index.ts` is a stub that only dispatches custom events instead of implementing real mount/unmount lifecycle integration with the feature registry.

Content scripts cannot call `chrome.tabs.create` directly — they must message the background script. The New Tab page (a WXT entrypoint) has the same restriction. The existing `ProtocolMap` in `contracts.ts` does not include a message for opening tabs.

## Goals / Non-Goals

**Goals:**
- Ensure no extension-triggered navigation or tab creation ever steals focus from the user's current page
- Add an `openBackgroundTab` message to the RPC protocol so any entrypoint can request background tab creation
- Replace all `window.location.assign` / `window.location.href` navigations with background tab opens
- Implement proper mount/unmount in the discovery-feed feature module
- Update tests to verify the new behavior (TDD — tests first)

**Non-Goals:**
- Changing any user-initiated navigation (e.g., the user typing a URL)
- Adding UI feedback when a background tab is opened (could be a follow-up)
- Refactoring the temporal routines scheduler or discovery feed data pipeline
- Making the discovery feed module render its own UI in the content script (the New Tab entrypoint already handles rendering)

## Decisions

### 1. New `openBackgroundTab` RPC message

**Decision**: Add `openBackgroundTab(data: { url: string }): void` to `ProtocolMap`.

**Rationale**: Content scripts and the New Tab entrypoint cannot access `chrome.tabs` directly. Rather than using raw `chrome.runtime.sendMessage` with untyped payloads, we extend the existing type-safe messaging contract. This follows the established pattern used by every other feature (`sendMessage('requestCompletion', ...)`, `sendMessage('reportSignal', ...)`).

**Alternatives considered**:
- *Reuse `chrome.runtime.sendMessage` directly*: Loses type safety, inconsistent with existing patterns.
- *Create a separate module for tab operations*: Over-engineering for a single message.
- *Use `window.open` with `_blank`*: Would open foreground tabs. Chrome doesn't support `window.open` with background flag.

**Handler implementation**: The background script registers a handler that calls `chrome.tabs.create({ url, active: false })`.

### 2. Temporal Routines: Add `active: false`

**Decision**: Change the `openTab` dependency in `background/index.ts` from `chrome.tabs.create({ url })` to `chrome.tabs.create({ url, active: false })`.

**Rationale**: One-character fix. The spec already says "open predicted tabs in the background" — the implementation simply doesn't enforce it. No architectural change needed.

### 3. Predictive Pre-load: Replace `window.location.assign` with `sendMessage('openBackgroundTab')`

**Decision**: The `onNavigate` callback in the predictive-preload mount function will call `sendMessage('openBackgroundTab', { url })` instead of `window.location.assign(url)`.

**Rationale**: The user is reading a page and clicks "Up Next" to peek at a prediction. Navigating away destroys their current reading context. Opening in a background tab lets them continue reading and switch to the prediction at their own pace.

### 4. Discovery Feed: Replace `window.location.href` with `sendMessage('openBackgroundTab')`

**Decision**: The `handleClick` function in `newtab/App.tsx` will call `sendMessage('openBackgroundTab', { url: item.url })` instead of `window.location.href = item.url`.

**Rationale**: The user is browsing the discovery feed and wants to save interesting articles. Opening in a background tab preserves the feed so they can continue browsing and queue up multiple articles.

### 5. Discovery Feed Module: Implement real mount/unmount

**Decision**: Replace the event-dispatch stub in `discovery-feed/index.ts` with a proper implementation that:
- `shouldActivate`: Returns `true` only on `chrome://newtab` or `chrome-search://local-ntp` (unchanged).
- `mount`: Dispatches the mount event to signal the New Tab React app. The actual rendering is handled by the WXT newtab entrypoint, so the content-script-side module simply acts as a lifecycle bridge.
- `unmount`: Dispatches the unmount event and cleans up any state.

**Rationale**: The discovery feed is unique — its UI lives in a dedicated WXT entrypoint (`newtab/App.tsx`), not in the content script shadow DOM. The feature module's role is limited to lifecycle signaling so the feature toggle can enable/disable it. The current stub already does this via events, but lacks cleanup and proper state tracking. Adding a `mounted` flag and cleaning up on unmount makes it a real lifecycle participant.

## Risks / Trade-offs

- **UX change for "Up Next" clicks**: Users who expected in-tab navigation will now get a background tab. This is intentional per the no-focus-stealing requirement, but may need a brief visual indicator (toast) in a follow-up. → *Mitigation*: The breathing light on the new tab signals that the extension opened something.
- **Discovery Feed card clicks now accumulate tabs**: Users clicking many cards will open many background tabs. → *Mitigation*: This is standard browser behavior (Cmd/Ctrl+click). Could add a tab-limit in a future iteration.
- **Race condition on `openBackgroundTab`**: If the message handler hasn't registered when a content script sends the message. → *Mitigation*: The background service worker always initializes before content scripts run in MV3.
