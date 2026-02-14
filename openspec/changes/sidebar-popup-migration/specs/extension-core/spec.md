## ADDED Requirements

### Requirement: Toolbar icon opens side panel
The extension SHALL open the side panel when the user clicks the toolbar icon, instead of showing a popup.

#### Scenario: Side panel behavior configured on startup
- **WHEN** the background service worker starts
- **THEN** it SHALL call `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`

#### Scenario: Toolbar icon click opens side panel
- **WHEN** the user clicks the extension's toolbar icon
- **THEN** the side panel SHALL open (or gain focus if already open)
- **THEN** no popup SHALL be displayed

## REMOVED Requirements

### Requirement: Extension manifest name is "This Is All You Need" — Popup component heading scenario
**Reason**: The popup entry point is removed entirely. The popup component heading scenario (`src/entrypoints/popup/App.tsx` renders heading "This Is All You Need"`) no longer applies because the popup files are deleted.
**Migration**: Domain controls previously in the popup are now in the side panel header. No heading is needed — the side panel has its own "Browser Agent" title.

### Requirement: Popup HTML title scenario
**Reason**: The popup entry point (`src/entrypoints/popup/index.html`) is deleted. There is no popup HTML to set a title on.
**Migration**: No replacement needed. Side panel HTML title remains "Browser Agent".

## MODIFIED Requirements

### Requirement: Background service worker registers icon toggle
The background service worker SHALL register tab-based icon update listeners but SHALL NOT register an `action.onClicked` listener, since toolbar clicks now open the side panel.

#### Scenario: Icon updates on tab activation
- **WHEN** the user switches to a different tab
- **THEN** the extension icon SHALL update to active or inactive based on the tab's domain whitelist status

#### Scenario: Icon updates on tab URL change
- **WHEN** a tab's URL changes
- **THEN** the extension icon SHALL update to active or inactive based on the new domain's whitelist status

#### Scenario: No action.onClicked listener registered
- **WHEN** `registerIconToggle()` is called
- **THEN** it SHALL NOT register a `chrome.action.onClicked` listener
- **THEN** `handleIconClick` SHALL be removed or unexported
