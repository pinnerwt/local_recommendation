## 1. Remove popup and wire toolbar to side panel

- [x] 1.1 Add `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` call in `src/entrypoints/background/index.ts` inside `defineBackground()`
- [x] 1.2 Remove `chrome.action.onClicked` listener from `registerIconToggle()` in `src/entrypoints/background/icon-toggle.ts` — remove or unexport `handleIconClick`, keep `updateIconForTab` and the tab-activated/tab-updated listeners
- [x] 1.3 Delete `src/entrypoints/popup/` directory (App.tsx, main.tsx, index.html)
- [x] 1.4 Update tests in `src/entrypoints/background/background.test.ts` for the removed `action.onClicked` listener and added `setPanelBehavior` call
- [x] 1.5 Update tests in `src/entrypoints/background/handlers.test.ts` if any reference popup-specific behavior

## 2. Add domain controls to sidebar header

- [x] 2.1 Write tests for domain controls: domain name display, enable/disable toggle, mute button visibility, mute-when-already-muted hidden, no-domain-controls for non-http tabs
- [x] 2.2 Add domain state (`domain`, `whitelisted`, `muted`, `loading`) to sidepanel `App.tsx` using `useState` hooks
- [x] 2.3 Fetch domain state on mount via `chrome.tabs.query({ active: true, currentWindow: true })` + `sendMessage('isDomainWhitelisted')` + `sendMessage('isDomainMuted')` — same pattern as old popup
- [x] 2.4 Add `visibilitychange` listener to re-fetch domain state when side panel regains focus
- [x] 2.5 Render domain control strip below header: domain name (truncated), "Enable"/"Disable" button calling `sendMessage('toggleDomain')`, conditional "Mute 1h" button calling `sendMessage('muteDomain')` with `durationMs: 3600000`
- [x] 2.6 Hide domain control strip when no valid domain (non-http tabs, no active tab)
- [x] 2.7 Add inline styles for domain control strip matching existing `panelStyles` pattern

## 3. Add settings gear icon to sidebar header

- [x] 3.1 Write tests for gear icon: renders in header, click calls `chrome.runtime.openOptionsPage()`
- [x] 3.2 Add inline SVG gear icon button to the header row in `App.tsx`, right-aligned (use `marginLeft: 'auto'` or flex spacer)
- [x] 3.3 Wire click handler to `chrome.runtime.openOptionsPage()`
- [x] 3.4 Add inline styles for gear icon button (16×16 SVG, transparent background, pointer cursor, hover opacity)

## 4. Add quick-action buttons to sidebar empty state

- [x] 4.1 Write tests for quick actions: shown when messages empty, hidden when messages exist, click sends predefined prompt, disabled during streaming
- [x] 4.2 Define `QUICK_ACTIONS` constant array with `{ label: string, prompt: string }` entries: "Summarize this page", "Extract key points", "Find all links", "Translate this page"
- [x] 4.3 Render quick-action buttons in the existing empty state section of `App.tsx` — each button calls `ctrl.sendMessage(action.prompt)` on click
- [x] 4.4 Disable quick-action buttons when `state.isStreaming === true`
- [x] 4.5 Add inline styles for quick-action buttons (pill/chip style, consistent with existing `sendButton` palette)

## 5. Verify and clean up

- [x] 5.1 Run full test suite (`bun test`) and fix any failures
- [x] 5.2 Run `lsp_diagnostics` on all changed files to confirm no type errors
- [x] 5.3 Build the extension and verify no build errors
