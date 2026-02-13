## ADDED Requirements

### Requirement: LLM provider configuration UI
The settings page SHALL provide input fields for configuring the LLM provider: API base URL, API key (masked input), and model identifier. Changes SHALL persist to `chrome.storage.local` immediately.

#### Scenario: User configures LLM provider
- **WHEN** the user enters a URL, API key, and model name in the LLM settings section
- **THEN** the values SHALL be saved to `chrome.storage.local`
- **THEN** a "Test Connection" button SHALL validate the configuration by making a minimal API call

#### Scenario: API key is masked in the UI
- **WHEN** the settings page displays the saved API key
- **THEN** it SHALL show a masked version (e.g., `sk-...abc123`)
- **THEN** the full key SHALL only be visible when the user clicks "reveal"

#### Scenario: Invalid configuration shows error
- **WHEN** the "Test Connection" fails (invalid URL, bad API key, or model not found)
- **THEN** the settings page SHALL display a clear error message indicating the failure reason

### Requirement: Feature toggles per capability
The settings page SHALL display a toggle switch for each of the extension's features, allowing the user to enable or disable individual capabilities.

#### Scenario: All features are listed with toggles
- **WHEN** the settings page loads
- **THEN** it SHALL display a list of all capabilities (predictive-preload, web-summaries, auto-interactions, content-filter, discovery-feed, temporal-routines, intent-labeling, browser-agent)
- **THEN** each capability SHALL have an on/off toggle reflecting its current state

#### Scenario: Toggling a feature takes effect immediately
- **WHEN** the user toggles a feature off
- **THEN** the feature SHALL be deactivated across all tabs without requiring a page reload
- **THEN** the toggle state SHALL be persisted to `chrome.storage.local`

### Requirement: Breathing light color picker
The settings page SHALL include a color picker for customizing the breathing light border effect color applied to extension-opened tabs.

#### Scenario: User selects a custom color
- **WHEN** the user picks a color from the color picker
- **THEN** the selected color SHALL be saved to `chrome.storage.local`
- **THEN** all extension-opened tabs SHALL update to use the new color in real-time

#### Scenario: Default color is applied on first install
- **WHEN** no custom color has been set
- **THEN** the breathing light SHALL use a default blue glow color

### Requirement: Domain whitelist management UI
The settings page SHALL display the current domain whitelist with the ability to add, remove, and search domains.

#### Scenario: Whitelist displays all approved domains
- **WHEN** the settings page loads
- **THEN** it SHALL show a searchable list of all whitelisted domains sorted alphabetically

#### Scenario: User removes a domain from settings
- **WHEN** the user clicks the remove button next to a domain
- **THEN** the domain SHALL be removed from the whitelist
- **THEN** any active features on that domain's tabs SHALL deactivate

#### Scenario: User adds a domain manually
- **WHEN** the user types a domain name and clicks "Add"
- **THEN** the domain SHALL be added to the whitelist
- **THEN** the domain SHALL be validated as a properly formatted hostname

### Requirement: Cached extraction plan viewer and editor
The settings page SHALL display cached declarative extraction plans with the ability to view, edit, and delete plans per domain. The extraction plans section SHALL load real cached plans from storage via messaging rather than returning empty data.

#### Scenario: Cached plans are listed by domain
- **WHEN** the settings page loads the extraction plans section
- **THEN** it SHALL iterate over whitelisted domains and fetch each domain's cached extraction plan via `getExtractionPlan` messaging
- **THEN** domains with cached plans SHALL be displayed in a list sorted alphabetically

#### Scenario: User edits an extraction plan
- **WHEN** the user clicks "Edit" on a cached plan
- **THEN** a JSON editor SHALL open with the plan's content
- **THEN** the user SHALL be able to modify selectors, transforms, and strip rules
- **THEN** saving SHALL validate the JSON structure before persisting via messaging

#### Scenario: User deletes an extraction plan
- **WHEN** the user clicks "Delete" on a cached plan
- **THEN** the plan SHALL be removed from the cached extraction plan storage
- **THEN** the list SHALL update to reflect the removal

### Requirement: Token usage dashboard
The settings page SHALL display a dashboard showing LLM token usage statistics broken down by feature and time period.

#### Scenario: Dashboard shows aggregate token usage
- **WHEN** the user views the token usage dashboard
- **THEN** it SHALL display total input tokens, total output tokens, and estimated cost (based on a configurable price-per-token)

#### Scenario: Usage is broken down by feature
- **WHEN** the dashboard is displayed
- **THEN** it SHALL show a per-feature breakdown with bar charts or a table showing each feature's token consumption

#### Scenario: Time period filter is available
- **WHEN** the user selects a time period (today, this week, this month, all time)
- **THEN** the dashboard SHALL filter token usage to the selected period
