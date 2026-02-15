## ADDED Requirements

### Requirement: Subscription section as first settings section
The settings page SHALL include a "Subscription" section positioned as the first section in `SECTION_DEFINITIONS`, above "LLM Configuration".

#### Scenario: Subscription section appears first
- **WHEN** the settings page loads
- **THEN** the "Subscription" section SHALL be the first section visible, above "LLM Configuration"

#### Scenario: SectionId type includes subscription
- **WHEN** the `SectionId` type is defined
- **THEN** it SHALL include `'subscription'` as a valid value

#### Scenario: SectionDepsMap includes subscription
- **WHEN** the `SectionDepsMap` type is defined
- **THEN** it SHALL include a `'subscription'` key with a deps type providing `loadStatus`, `activateTrial`, `getCheckoutUrl`, and `getBillingPortalUrl` functions

## MODIFIED Requirements

### Requirement: Feature toggles per capability
The settings page SHALL display a toggle switch for each of the extension's features, allowing the user to enable or disable individual capabilities. Premium features on free tier SHALL display a lock icon instead of a functional toggle.

#### Scenario: All features are listed with toggles
- **WHEN** the settings page loads
- **THEN** it SHALL display a list of all capabilities (predictive-preload, web-summaries, auto-interactions, content-filter, discovery-feed, temporal-routines, intent-labeling, browser-agent)
- **THEN** each capability SHALL have either an on/off toggle (if unlocked) or a lock icon (if locked by subscription tier)

#### Scenario: Toggling a feature takes effect immediately
- **WHEN** the user toggles an unlocked feature off
- **THEN** the feature SHALL be deactivated across all tabs without requiring a page reload
- **THEN** the toggle state SHALL be persisted to `chrome.storage.local`

#### Scenario: Premium features locked on free tier
- **WHEN** the settings page loads with a free-tier subscription
- **THEN** discovery-feed, web-summaries, browser-agent, and temporal-routines SHALL display a lock icon instead of a toggle switch

#### Scenario: Clicking locked toggle scrolls to subscription section
- **WHEN** the user clicks a locked premium feature
- **THEN** the page SHALL scroll to the subscription section

#### Scenario: Free features always show functional toggle
- **WHEN** the settings page loads on any tier
- **THEN** predictive-preload, intent-labeling, content-filter, and auto-interactions SHALL always show functional toggles

#### Scenario: Premium or trial tier shows all toggles
- **WHEN** the settings page loads with a premium or trial subscription
- **THEN** all 8 features SHALL display functional toggle switches with no lock icons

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

## ADDED Requirements

### Requirement: Domain Filter section replaces Domain Whitelist section
The settings page SHALL display a "Domain Filter" section (replacing the former "Domain Whitelist") that includes a mode selector and a contextual domain list.

#### Scenario: SectionId type uses domain-filter
- **WHEN** the `SectionId` type is defined
- **THEN** it SHALL include `'domain-filter'` as a valid value
- **THEN** it SHALL NOT include `'domain-whitelist'`

#### Scenario: SECTION_DEFINITIONS uses Domain Filter title
- **WHEN** the `SECTION_DEFINITIONS` array is defined
- **THEN** it SHALL contain an entry with `id: 'domain-filter'` and `title: 'Domain Filter'`
- **THEN** the "Domain Filter" entry SHALL appear in the same position as the former "Domain Whitelist" entry

#### Scenario: SectionDepsMap includes domain-filter with mode operations
- **WHEN** the `SectionDepsMap` type is defined
- **THEN** it SHALL include a `'domain-filter'` key with a deps type providing `loadDomains`, `addDomain`, `removeDomain`, `getMode`, and `setMode` functions

### Requirement: Domain Filter mode selector
The Domain Filter section SHALL display a mode selector that allows the user to switch between whitelist and blacklist modes.

#### Scenario: Mode selector renders with current mode
- **WHEN** the Domain Filter section loads
- **THEN** it SHALL display a segmented control with two options: "Whitelist" and "Blacklist"
- **THEN** the currently active mode SHALL be visually highlighted

#### Scenario: Switching to blacklist mode
- **WHEN** the user selects "Blacklist" in the mode selector
- **THEN** the system SHALL call `setFilterMode` with `'blacklist'`
- **THEN** the domain list SHALL reload to show the blacklist domains
- **THEN** the contextual label SHALL update to "Disabled Sites"

#### Scenario: Switching to whitelist mode
- **WHEN** the user selects "Whitelist" in the mode selector
- **THEN** the system SHALL call `setFilterMode` with `'whitelist'`
- **THEN** the domain list SHALL reload to show the whitelist domains
- **THEN** the contextual label SHALL update to "Enabled Sites"

### Requirement: Domain list adapts to active mode
The Domain Filter section SHALL display contextual labels and operate on the domain list corresponding to the active filter mode.

#### Scenario: Whitelist mode shows enabled sites
- **WHEN** the filter mode is `'whitelist'`
- **THEN** the domain list heading SHALL read "Enabled Sites"
- **THEN** the add input placeholder SHALL read "Add site to enable..."
- **THEN** the listed domains SHALL be loaded from the whitelist

#### Scenario: Blacklist mode shows disabled sites
- **WHEN** the filter mode is `'blacklist'`
- **THEN** the domain list heading SHALL read "Disabled Sites"
- **THEN** the add input placeholder SHALL read "Add site to disable..."
- **THEN** the listed domains SHALL be loaded from the blacklist

#### Scenario: Adding a domain in blacklist mode
- **WHEN** the filter mode is `'blacklist'`
- **WHEN** the user enters a valid domain and clicks "Add"
- **THEN** the domain SHALL be added to `domainBlacklist` via `toggleDomain`
- **THEN** the domain list SHALL update to show the newly added domain

#### Scenario: Removing a domain in blacklist mode
- **WHEN** the filter mode is `'blacklist'`
- **WHEN** the user clicks "Remove" on a listed domain
- **THEN** the domain SHALL be removed from `domainBlacklist` via `toggleDomain`
- **THEN** the domain list SHALL update to no longer show the removed domain

#### Scenario: Domain search works in both modes
- **WHEN** the user types in the search input
- **THEN** the displayed domain list SHALL be filtered to domains containing the search term, regardless of active mode

### Requirement: Developer section with debug mode toggle
The settings page SHALL include a "Developer" section that contains a toggle for enabling and disabling debug mode. This section SHALL appear as the last section in `SECTION_DEFINITIONS`.

#### Scenario: Developer section appears in settings page
- **WHEN** the settings page loads
- **THEN** a "Developer" section SHALL be visible as the last section

#### Scenario: SectionId type includes developer
- **WHEN** the `SectionId` type is defined
- **THEN** it SHALL include `'developer'` as a valid value

#### Scenario: SECTION_DEFINITIONS includes Developer entry
- **WHEN** the `SECTION_DEFINITIONS` array is defined
- **THEN** it SHALL contain an entry with `id: 'developer'` and `title: 'Developer'`
- **THEN** this entry SHALL be the last item in the array

#### Scenario: Debug mode toggle renders with current state
- **WHEN** the Developer section loads
- **THEN** it SHALL display a labeled toggle switch for "Debug Mode"
- **THEN** the toggle SHALL reflect the current value of `local:debugMode` (default: off)

#### Scenario: Enabling debug mode updates storage
- **WHEN** the user toggles debug mode on
- **THEN** the system SHALL call `setDebugMode(true)`
- **THEN** the toggle SHALL visually reflect the enabled state

#### Scenario: Disabling debug mode updates storage
- **WHEN** the user toggles debug mode off
- **THEN** the system SHALL call `setDebugMode(false)`
- **THEN** the toggle SHALL visually reflect the disabled state

#### Scenario: Debug mode description text
- **WHEN** the Developer section renders
- **THEN** it SHALL display descriptive text below the toggle explaining that debug mode enables detailed logging to the browser console for troubleshooting

#### Scenario: SectionDepsMap includes developer with debug mode operations
- **WHEN** the `SectionDepsMap` type is defined
- **THEN** it SHALL include a `'developer'` key with a deps type providing `getDebugMode` and `setDebugMode` functions
