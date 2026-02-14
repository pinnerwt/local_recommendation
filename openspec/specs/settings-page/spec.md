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
The options page SHALL be openable from the side panel via a gear icon in the sidebar header, providing a discoverable navigation path to settings.

#### Scenario: Gear icon opens options page
- **WHEN** the user clicks the gear icon in the side panel header
- **THEN** `chrome.runtime.openOptionsPage()` SHALL be called
- **THEN** the options page SHALL open in a new tab

#### Scenario: Options page content unchanged
- **WHEN** the options page opens via the gear icon
- **THEN** it SHALL display the same settings sections (Subscription, LLM Configuration, Feature Toggles, Domain Whitelist, Breathing Light, Extraction Plans, Token Usage) as when accessed via `chrome://extensions`
