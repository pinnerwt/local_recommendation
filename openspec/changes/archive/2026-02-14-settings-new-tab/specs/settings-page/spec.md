## MODIFIED Requirements

### Requirement: Settings accessible from sidebar gear icon
The settings page SHALL be openable from the side panel via a gear icon in the sidebar header, providing a discoverable navigation path to settings. The settings page SHALL open as a regular extension tab in the background without stealing focus from the current window.

#### Scenario: Gear icon opens settings tab in background
- **WHEN** the user clicks the gear icon in the side panel header
- **THEN** the sidepanel SHALL send an `openSettings` message to the background service worker
- **THEN** the background worker SHALL call `chrome.tabs.create` with `{ url: chrome.runtime.getURL('settings.html'), active: false }`
- **THEN** the settings page SHALL open in a new background tab without stealing focus

#### Scenario: Settings tab reuses existing tab if already open
- **WHEN** the user clicks the gear icon in the side panel header
- **WHEN** a tab with the settings page URL is already open
- **THEN** the background worker SHALL focus the existing settings tab instead of opening a new one

#### Scenario: Settings page content unchanged
- **WHEN** the settings page opens via the gear icon
- **THEN** it SHALL display the same settings sections (Subscription, LLM Configuration, Feature Toggles, Domain Filter, Breathing Light, Extraction Plans, Token Usage)

#### Scenario: Settings entrypoint is an unlisted page
- **WHEN** the extension is built
- **THEN** the manifest SHALL NOT contain an `options_page` or `options_ui` entry
- **THEN** the settings page SHALL be served as a WXT unlisted page at `settings.html`
