## Why

The domain whitelist Enable/Disable button in the sidepanel is invisible when `loadDomainState()` fails to resolve the active tab's domain. The render guard `domainState.domain && !domainState.loading` silently hides the entire domain strip on any failure — no error message, no retry, no feedback. There are at least 7 code paths in `loadDomainState()` that return `domain: null`, all of which cause the button to vanish without explanation.

## What Changes

- **Add error/retry UI to the sidepanel domain strip** — when domain resolution fails, show an informative state (e.g., "Cannot detect page" or a retry button) instead of hiding the strip entirely.
- **Add a `chrome.tabs.onActivated` listener** — refresh domain state when the user switches tabs, so the button appears/disappears as expected without requiring the sidepanel to be re-opened or hidden/shown.
- **Distinguish failure modes** — differentiate between "no domain available" (chrome://, file:// pages) and "domain resolution failed" (messaging error, timeout) so the UI can respond appropriately.
- **Add missing test coverage** — cover `sendMessage` failures, partial failures, and tab-switch refresh scenarios that are currently untested.

## Capabilities

### New Capabilities

_(none — this is a bug fix within existing capability boundaries)_

### Modified Capabilities

- `extension-core`: The sidepanel domain strip SHALL always render when the sidepanel is open, showing contextual state (domain + toggle, unsupported page notice, or error/retry) instead of silently hiding on failure.

## Impact

- **`src/entrypoints/sidepanel/App.tsx`** — domain strip render condition changes from silent hide to always-visible with contextual states.
- **`src/entrypoints/sidepanel/chat-controller.ts`** — `DomainState` type and `loadDomainState` need an error/reason field to distinguish failure modes.
- **`src/entrypoints/sidepanel/sidepanel.test.ts`** — new test cases for error states, message failures, and tab-switch refresh.
- No storage, background handler, or content script changes expected.
