## ADDED Requirements

### Requirement: Settings accessible from sidebar gear icon
The options page SHALL be openable from the side panel via a gear icon in the sidebar header, providing a discoverable navigation path to settings.

#### Scenario: Gear icon opens options page
- **WHEN** the user clicks the gear icon in the side panel header
- **THEN** `chrome.runtime.openOptionsPage()` SHALL be called
- **THEN** the options page SHALL open in a new tab

#### Scenario: Options page content unchanged
- **WHEN** the options page opens via the gear icon
- **THEN** it SHALL display the same settings sections (Subscription, LLM Configuration, Feature Toggles, Domain Whitelist, Breathing Light, Extraction Plans, Token Usage) as when accessed via `chrome://extensions`
