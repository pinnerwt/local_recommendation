## MODIFIED Requirements

### Requirement: Background service worker registers icon toggle
The background service worker SHALL register tab-based icon update listeners but SHALL NOT register an `action.onClicked` listener, since toolbar clicks now open the side panel.

#### Scenario: Icon updates on tab activation
- **WHEN** the user switches to a different tab
- **THEN** the extension icon SHALL update to active or inactive based on the tab's domain activation status (respecting the current filter mode)

#### Scenario: Icon updates on tab URL change
- **WHEN** a tab's URL changes
- **THEN** the extension icon SHALL update to active or inactive based on the new domain's activation status (respecting the current filter mode)

#### Scenario: No action.onClicked listener registered
- **WHEN** `registerIconToggle()` is called
- **THEN** it SHALL NOT register a `chrome.action.onClicked` listener
- **THEN** `handleIconClick` SHALL be removed or unexported

### Requirement: Domain state includes failure reason
The `DomainState` type SHALL include a `reason` field that distinguishes why `domain` is null, enabling the UI to render contextual feedback instead of silently hiding.

#### Scenario: Unsupported protocol detected
- **WHEN** `loadDomainState()` resolves the active tab URL with a non-http/https protocol (e.g., `chrome://`, `file://`, `about:`)
- **THEN** it SHALL return `domain: null` with `reason: 'unsupported-page'`

#### Scenario: No active tab available
- **WHEN** `loadDomainState()` receives an empty tab array or a tab without a URL
- **THEN** it SHALL return `domain: null` with `reason: 'no-tab'`

#### Scenario: Messaging or runtime error during resolution
- **WHEN** `loadDomainState()` catches an exception from `isDomainWhitelisted` or `isDomainMuted` message calls
- **THEN** it SHALL return `domain: null` with `reason: 'error'`

#### Scenario: Domain resolved successfully
- **WHEN** `loadDomainState()` successfully resolves the active tab hostname and queries domain activation and mute status
- **THEN** it SHALL return the resolved `domain` with `reason: null`
- **THEN** `whitelisted` SHALL reflect whether the domain is active under the current filter mode (true in whitelist mode if whitelisted, true in blacklist mode if not blacklisted)
