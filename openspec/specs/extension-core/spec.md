## ADDED Requirements

### Requirement: WXT scaffold with Manifest V3 entrypoints
The extension SHALL be scaffolded using WXT framework with TypeScript and target Chrome Manifest V3. The project SHALL define the following entrypoints: background (service worker), content script, popup, side panel, new tab, and options page.

#### Scenario: Extension loads with all entrypoints registered
- **WHEN** the extension is installed in Chrome
- **THEN** Chrome SHALL register the background service worker, content script (with match pattern `<all_urls>`), popup action, side panel, new tab override, and options page

#### Scenario: WXT dev mode hot-reloads changes
- **WHEN** a source file is modified during development
- **THEN** WXT SHALL trigger a hot-reload of the affected entrypoint without requiring manual extension reinstall

### Requirement: Domain whitelist management with default-blacklist model
All domains SHALL be blacklisted by default. The extension SHALL maintain a persistent whitelist of user-approved domains in `chrome.storage.local`. Only whitelisted domains SHALL receive content script feature activation.

#### Scenario: New domain is blacklisted by default
- **WHEN** the user navigates to a domain not in the whitelist
- **THEN** the content script SHALL skip all feature activation and signal collection for that page

#### Scenario: User whitelists a domain
- **WHEN** the user clicks the extension icon on a blacklisted domain
- **THEN** the domain SHALL be added to the whitelist in `chrome.storage.local`
- **THEN** content script features SHALL activate on the current page without requiring a reload

#### Scenario: User removes a domain from whitelist
- **WHEN** the user clicks the extension icon on a whitelisted domain
- **THEN** the domain SHALL be removed from the whitelist
- **THEN** all active features on that domain's pages SHALL unmount immediately

#### Scenario: Whitelist persists across browser restarts
- **WHEN** the browser is closed and reopened
- **THEN** the domain whitelist SHALL retain all previously added domains

### Requirement: Icon toggle for per-domain enable/disable
The extension icon in the browser toolbar SHALL visually indicate whether the current domain is whitelisted or blacklisted. Clicking the icon SHALL toggle the domain's whitelist status.

#### Scenario: Icon shows enabled state on whitelisted domain
- **WHEN** the user is on a whitelisted domain
- **THEN** the extension icon SHALL display an "active" visual state (e.g., colored icon)

#### Scenario: Icon shows disabled state on blacklisted domain
- **WHEN** the user is on a non-whitelisted domain
- **THEN** the extension icon SHALL display an "inactive" visual state (e.g., greyed-out icon)

#### Scenario: Icon click toggles domain status
- **WHEN** the user clicks the extension icon
- **THEN** the domain's whitelist status SHALL toggle (add if absent, remove if present)
- **THEN** the icon visual state SHALL update immediately

### Requirement: One-hour mute functionality
The extension SHALL support a "mute" action that disables all extension activity on the current domain for exactly 1 hour. Mute state SHALL be stored in `chrome.storage.session`.

#### Scenario: User mutes the extension
- **WHEN** the user triggers the mute action from the popup
- **THEN** all extension features SHALL deactivate on the current domain
- **THEN** a mute-until timestamp SHALL be stored in `chrome.storage.session`

#### Scenario: Mute expires after 1 hour
- **WHEN** 1 hour has elapsed since the mute was activated
- **THEN** the extension SHALL resume normal operation on the muted domain
- **THEN** the mute-until timestamp SHALL be cleared

#### Scenario: Mute does not persist across browser restarts
- **WHEN** the browser is closed and reopened during an active mute
- **THEN** the mute SHALL NOT be restored (session storage is cleared)

### Requirement: Breathing light effect on extension-opened tabs
Tabs opened by the extension (e.g., from temporal routines workspace preparation) SHALL display a configurable breathing light border effect to visually distinguish them from user-opened tabs. The background service worker's `applyBreathingLight` callback SHALL send a real message to the content script to enable the effect.

#### Scenario: Extension-opened tab shows breathing light
- **WHEN** the extension opens a new tab via workspace preparation
- **THEN** the background service worker SHALL send a `enableBreathingLight` message to the tab's content script via `chrome.tabs.sendMessage`
- **THEN** the content script SHALL instantiate the `BreathingLight` class with the configured color from storage

#### Scenario: Content script listens for breathing light activation
- **WHEN** the content script bootstraps on a page
- **THEN** it SHALL register a message listener for `enableBreathingLight` messages
- **THEN** upon receiving the message, it SHALL create and enable a `BreathingLight` instance on the document

#### Scenario: Breathing light color is configurable
- **WHEN** the user changes the breathing light color in settings
- **THEN** all extension-opened tabs SHALL update to use the new color

#### Scenario: Breathing light can be disabled
- **WHEN** the user disables the breathing light feature in settings
- **THEN** no extension-opened tabs SHALL display the border effect
