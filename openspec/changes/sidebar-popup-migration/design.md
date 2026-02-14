## Context

The extension currently has three separate UI surfaces: a **popup** (domain toggle/mute), a **side panel** (chat interface), and an **options page** (full settings). The popup and side panel are disconnected — they share no state and serve different purposes. The toolbar icon click currently toggles domain whitelist status via `chrome.action.onClicked` in `icon-toggle.ts`, which is invisible (no feedback beyond icon change).

The side panel already has a full chat interface with streaming, task steps, and session persistence. The popup's domain controls are simple enough to embed in the sidebar header. The options page exists but is only reachable through `chrome://extensions`.

**Key constraint**: `chrome.action.onClicked` only fires when there is no popup registered. Once we remove the popup, we can use this event — but we're replacing it with `sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` instead, which means `action.onClicked` will no longer fire. The icon toggle behavior currently in `icon-toggle.ts` must be reworked.

## Goals / Non-Goals

**Goals:**
- Consolidate all user-facing controls into the side panel as the single UI surface
- Make domain enable/disable and mute accessible from the sidebar header
- Provide quick-action buttons in empty chat state to reduce friction for common tasks
- Make settings one click away via a gear icon in the sidebar header
- Toolbar icon click opens the side panel

**Non-Goals:**
- Redesigning the chat interface itself (message bubbles, streaming, task steps stay as-is)
- Changing how the options page works internally
- Adding new RPC messages or background handlers (reuse existing ones)
- Changing the icon toggle logic for tab-based icon updates (active/inactive icon per tab stays)

## Decisions

### 1. Toolbar icon → opens side panel (no popup)

**Choice**: Remove popup entry point entirely. Use `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` in the background script to make toolbar clicks open the side panel.

**Alternative considered**: Keep popup as a redirect that calls `chrome.sidePanel.open()`. Rejected — adds unnecessary code, and the Chrome API natively supports this behavior.

**Impact on `icon-toggle.ts`**: The `chrome.action.onClicked` listener that toggles domain whitelist will no longer fire (Chrome doesn't fire `action.onClicked` when `openPanelOnActionClick` is true). This is intentional — domain toggling moves to the sidebar header. The tab-activated and tab-updated listeners for icon updates remain unchanged.

### 2. Domain controls placement — sidebar header row

**Choice**: Add a compact domain control strip below the existing header, showing:
- Current domain name (truncated)
- A small toggle button: "Enable" / "Disable" depending on whitelist state
- When enabled: a "Mute 1h" button (conditionally shown, same as popup's behavior)

**Layout**: Horizontal row, same padding as header (14px 16px), separated by a thin border. Uses existing `sendMessage` RPC calls (`isDomainWhitelisted`, `toggleDomain`, `muteDomain`, `isDomainMuted`).

**Alternative considered**: Putting domain controls inside a dropdown/popover. Rejected — adds interaction complexity for two buttons. A visible strip is faster.

**State management**: Domain state is fetched on side panel mount via `chrome.tabs.query({ active: true, currentWindow: true })` — same pattern the popup used. State refreshes when the side panel regains focus (via `document.addEventListener('visibilitychange')`), since the user may have navigated to a different tab.

### 3. Quick-action buttons — in empty state only

**Choice**: Show quick-action buttons only in the empty state (when `state.messages.length === 0`). Each button has a label and sends a predefined prompt string via `ctrl.sendMessage()`.

**Initial actions**:
- "Summarize this page"
- "Extract key points"
- "Find all links"
- "Translate this page"

These are defined as a simple constant array in the sidepanel module — no config, no storage, no RPC.

**Alternative considered**: Always showing quick actions above the input bar. Rejected — clutters the chat view when conversation is active. The empty state is the natural home for discovery prompts.

### 4. Gear icon — SVG inline in header

**Choice**: Add a small gear icon button in the header row (right-aligned, next to the title). On click, it calls `chrome.runtime.openOptionsPage()` which opens the options page in a new tab.

**Icon approach**: Inline SVG element (no icon library dependency). The codebase uses no icon library — popup used emoji, sidebar uses Unicode. A simple 16×16 SVG gear is consistent with the lightweight approach.

**Alternative considered**: Using an emoji (⚙️). Rejected — renders inconsistently across OS/browser. SVG gives pixel control.

### 5. File structure — no new files

**Choice**: All changes go into existing files. The domain controls and quick actions are small enough to live directly in `App.tsx` as internal components (same pattern as the current `App` which has inline styles and single-file structure).

**Alternative considered**: Extracting `DomainControls.tsx` and `QuickActions.tsx` as separate files. Would be appropriate at larger scale, but these are ~30-50 lines each. Keeping them co-located follows the existing sidepanel pattern.

## Risks / Trade-offs

**[Risk] Domain state may be stale when side panel opens** → Mitigation: Fetch domain state on mount AND on `visibilitychange` event. Also refresh after toggle/mute actions complete.

**[Risk] `action.onClicked` no longer fires** → Mitigation: This is intentional. The `registerIconToggle()` function's click listener becomes dead code and should be removed. Tab-based icon updates (onActivated, onUpdated) are unaffected and must remain.

**[Risk] Quick action prompts may not suit all users** → Mitigation: Start with 4 universal actions. Can be made configurable later (non-goal for this change).

**[Risk] `chrome.runtime.openOptionsPage()` opens a new tab, which may steal focus** → Mitigation: Per AGENTS.md, features should not steal focus. However, `openOptionsPage()` is a user-initiated click — this is expected behavior for a settings page. No workaround needed since the user explicitly clicked the gear.

## Migration Plan

1. Add `sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` to background script
2. Remove `chrome.action.onClicked` listener from `icon-toggle.ts` (keep tab listeners)
3. Delete `src/entrypoints/popup/` directory
4. Add domain controls, gear icon, and quick actions to `src/entrypoints/sidepanel/App.tsx`
5. Update `wxt.config.ts` if needed (WXT auto-detects entry points, so removing popup dir may suffice)
6. Update tests

**Rollback**: Revert the commit. No data migration involved.

## Open Questions

None — all decisions are straightforward given existing patterns.
