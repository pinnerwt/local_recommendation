## ADDED Requirements

### Requirement: Domain controls in sidebar header
The side panel SHALL display domain whitelist and mute controls in the header area, replacing the removed popup functionality.

#### Scenario: Domain name displayed in sidebar header
- **WHEN** the side panel opens
- **THEN** the sidebar SHALL query the active tab and display the current domain name in a control strip below the header

#### Scenario: Enable button shown for non-whitelisted domain
- **WHEN** the active tab's domain is NOT whitelisted
- **THEN** the domain control strip SHALL display an "Enable" button
- **THEN** the "Mute 1h" button SHALL NOT be displayed

#### Scenario: Disable and mute buttons shown for whitelisted domain
- **WHEN** the active tab's domain IS whitelisted
- **THEN** the domain control strip SHALL display a "Disable" button
- **THEN** the domain control strip SHALL also display a "Mute 1h" button (unless already muted)

#### Scenario: Mute button hidden when already muted
- **WHEN** the active tab's domain is whitelisted AND currently muted
- **THEN** the domain control strip SHALL display the "Disable" button
- **THEN** the "Mute 1h" button SHALL NOT be displayed

#### Scenario: Clicking enable/disable toggles whitelist
- **WHEN** the user clicks the "Enable" or "Disable" button
- **THEN** the system SHALL call `sendMessage('toggleDomain', { domain })` to toggle the whitelist state
- **THEN** the button label and visibility of the mute button SHALL update to reflect the new state

#### Scenario: Clicking mute button mutes the domain
- **WHEN** the user clicks "Mute 1h"
- **THEN** the system SHALL call `sendMessage('muteDomain', { domain, durationMs: 3600000 })`
- **THEN** the mute button SHALL be hidden after the action completes

#### Scenario: Domain state refreshes on visibility change
- **WHEN** the side panel becomes visible again (e.g., user switches back from another tab)
- **THEN** the domain controls SHALL re-query the active tab and refresh the domain name, whitelist status, and mute status

#### Scenario: No domain controls for non-http tabs
- **WHEN** the active tab has no URL or a non-http URL (e.g., `chrome://`, `about:`)
- **THEN** the domain control strip SHALL be hidden

### Requirement: Settings gear icon in sidebar header
The side panel header SHALL include a gear icon button providing one-click access to the extension's options page.

#### Scenario: Gear icon displayed in header
- **WHEN** the side panel renders
- **THEN** a gear icon button SHALL be displayed in the header row, right-aligned

#### Scenario: Gear icon opens options page
- **WHEN** the user clicks the gear icon
- **THEN** the system SHALL call `chrome.runtime.openOptionsPage()` to open the settings page

## MODIFIED Requirements

### Requirement: Chat-to-action interface in side panel
The extension SHALL provide a chat interface in the Chrome Side Panel where the user can issue natural language commands that the system executes as multi-step browser actions.

#### Scenario: Side panel opens with chat interface
- **WHEN** the user opens the extension's side panel
- **THEN** a chat interface SHALL be displayed with a text input, message history, domain controls in the header, and a settings gear icon

#### Scenario: User issues a natural language command
- **WHEN** the user types a command like "Find the latest React release notes and save them to my Notion"
- **THEN** the system SHALL parse the intent and break it into executable steps
- **THEN** the system SHALL display the planned steps to the user before execution

#### Scenario: Chat history persists within session
- **WHEN** the user closes and reopens the side panel
- **THEN** the current session's chat history SHALL be preserved (stored in `chrome.storage.session`)
