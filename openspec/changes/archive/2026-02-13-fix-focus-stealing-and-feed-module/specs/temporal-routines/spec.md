## MODIFIED Requirements

### Requirement: Workspace preparation automation
The system SHALL pre-open tabs at predicted times based on learned temporal routines, preparing the user's workspace before they begin their routine.

#### Scenario: Tabs pre-open before routine time
- **WHEN** a temporal routine with confidence >0.8 is 5 minutes from its time slot
- **THEN** the system SHALL open predicted tabs in the background using `chrome.tabs.create` with `active: false`
- **THEN** the user's current tab SHALL NOT lose focus
- **THEN** the tabs SHALL be pre-loaded with content summaries via predictive-preload

#### Scenario: Pre-opened tabs are marked with breathing light
- **WHEN** tabs are opened by workspace preparation
- **THEN** the tabs SHALL display the breathing light effect to distinguish them from user-opened tabs

#### Scenario: Workspace preparation respects mute state
- **WHEN** the extension is muted
- **THEN** no workspace preparation actions SHALL execute
