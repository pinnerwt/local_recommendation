## Why

The popup is a dead-end surface—it shows domain toggle/mute controls but is disconnected from the main sidebar chat interface where users actually spend time. Meanwhile, the sidebar chat has an empty state that offers no actionable shortcuts, forcing users to type commands from scratch every time. Settings are only reachable via `chrome://extensions` → Details → Extension options, which most users never discover. These three UX gaps (fragmented controls, no quick actions, hidden settings) create unnecessary friction for routine tasks.

## What Changes

- **Remove popup entirely**: Delete `src/entrypoints/popup/` directory and remove popup registration from the extension. The sidebar is the sole UI surface. Clicking the toolbar icon should open the side panel instead.
- **Add domain controls to sidebar header**: Add a small enable/disable button in the sidebar header showing the current domain's whitelist status. When the domain is enabled, also show a "Mute for 1 hour" button. These replace the popup's domain controls.
- **Add quick-action buttons to sidebar empty state**: Replace the current "Type a command" empty state with a set of default action buttons (e.g., "Summarize this page", "Extract key points", "Find links", "Translate page") that inject predefined prompts into the chat via `ctrl.sendMessage()`.
- **Add gear icon for settings access**: Place a small gear (⚙) icon button in the sidebar header that opens the options page via `chrome.runtime.openOptionsPage()`, making settings discoverable without hunting through chrome://extensions.

## Capabilities

### New Capabilities
- `sidebar-quick-actions`: Default action buttons in the sidebar chat empty state that send predefined prompts, reducing friction for routine tasks.

### Modified Capabilities
- `browser-agent`: The sidebar chat interface gains domain controls (migrated from popup), quick-action buttons in empty state, and a settings gear icon in the header.
- `extension-core`: The popup entry point is removed entirely. The extension no longer registers a popup — clicking the toolbar icon opens the side panel instead.
- `settings-page`: Settings become accessible from the sidebar via a gear icon, adding a new navigation path to the options page.

## Impact

- **Files removed**: `src/entrypoints/popup/App.tsx`, `src/entrypoints/popup/main.tsx`, `src/entrypoints/popup/index.html`
- **Files modified**: `src/entrypoints/sidepanel/App.tsx`, `wxt.config.ts` (remove popup, configure toolbar icon to open side panel)
- **Files added**: Potentially a `DomainControls` component for the sidebar header
- **Tests affected**: `src/entrypoints/sidepanel/sidepanel.test.ts` (new tests for domain controls, quick actions, gear icon)
- **RPC dependencies**: Reuses existing messages (`isDomainWhitelisted`, `toggleDomain`, `muteDomain`, `isDomainMuted`) — no new background handlers needed
- **Manifest**: Remove popup action, configure `action` + `side_panel` so toolbar click opens side panel
- **Breaking**: Popup is gone. Users access domain controls and everything else from the sidebar.
