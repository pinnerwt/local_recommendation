## ADDED Requirements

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
- **WHEN** `loadDomainState()` successfully resolves the active tab hostname and queries whitelist/mute status
- **THEN** it SHALL return the resolved `domain` with `reason: null`

### Requirement: Side panel domain strip always renders when side panel is open
The side panel SHALL always display the domain strip area below the header, regardless of whether domain resolution succeeded or failed. The strip content SHALL vary based on domain state.

#### Scenario: Domain resolved — show domain name and toggle button
- **WHEN** `domainState.domain` is a non-null hostname and `domainState.loading` is false
- **THEN** the domain strip SHALL display the hostname and an Enable/Disable toggle button
- **THEN** the Enable button SHALL have a green background (`#22c55e`) and the Disable button SHALL have a red background (`#ef4444`)

#### Scenario: Unsupported page — show informative notice
- **WHEN** `domainState.domain` is null and `domainState.reason` is `'unsupported-page'`
- **THEN** the domain strip SHALL display a notice indicating the current page is not supported (e.g., "Not available on this page")
- **THEN** the strip SHALL NOT display the Enable/Disable button

#### Scenario: Error during resolution — show retry option
- **WHEN** `domainState.domain` is null and `domainState.reason` is `'error'`
- **THEN** the domain strip SHALL display an error notice with a retry button
- **THEN** clicking the retry button SHALL call `refreshDomainState()` again

#### Scenario: Loading state — show loading indicator
- **WHEN** `domainState.loading` is true
- **THEN** the domain strip SHALL display a loading indicator
- **THEN** the strip SHALL NOT display the Enable/Disable button or any error state

#### Scenario: No tab detected — show informative notice
- **WHEN** `domainState.domain` is null and `domainState.reason` is `'no-tab'`
- **THEN** the domain strip SHALL display a notice indicating no active tab was detected
- **THEN** the strip SHALL NOT display the Enable/Disable button

### Requirement: Side panel refreshes domain state on tab switch
The side panel SHALL listen for tab activation events and refresh domain state when the user switches to a different tab, ensuring the domain strip reflects the currently active tab.

#### Scenario: Tab activated triggers domain refresh
- **WHEN** the user switches to a different browser tab while the side panel is open
- **THEN** the side panel SHALL call `refreshDomainState()` to update the domain strip

#### Scenario: Tab URL changes trigger domain refresh
- **WHEN** the active tab navigates to a new URL while the side panel is open
- **THEN** the side panel SHALL call `refreshDomainState()` to update the domain strip

#### Scenario: Cleanup on unmount
- **WHEN** the side panel component unmounts
- **THEN** all tab event listeners SHALL be removed to prevent memory leaks
