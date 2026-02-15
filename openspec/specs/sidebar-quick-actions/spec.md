## ADDED Requirements

### Requirement: Generate extraction plan button in sidebar header
The side panel header SHALL include a "Generate extraction plan" icon button positioned to the left of the existing settings gear icon. The button SHALL trigger extraction plan generation for the current tab's domain.

#### Scenario: Plan generation button appears in header
- **WHEN** the side panel renders
- **THEN** the header SHALL display a plan generation icon button next to the settings gear icon
- **THEN** the button SHALL have an aria-label of "Generate extraction plan"

#### Scenario: Clicking the button triggers plan generation for current domain
- **WHEN** the user clicks the plan generation button
- **WHEN** the current tab is on a valid HTTP/HTTPS page
- **THEN** the system SHALL retrieve the current tab's domain and page HTML
- **THEN** the system SHALL call `generateExtractionPlan` with the domain and HTML
- **THEN** the button SHALL display a loading indicator (spinner) during generation

#### Scenario: Button shows success state after generation completes
- **WHEN** plan generation completes successfully
- **THEN** the button SHALL briefly display a checkmark icon
- **THEN** the button SHALL return to its default icon state after 2 seconds

#### Scenario: Button shows error state on generation failure
- **WHEN** plan generation fails (LLM error, network error, etc.)
- **THEN** the button SHALL briefly display an error indicator
- **THEN** the button SHALL return to its default icon state and remain clickable for retry

#### Scenario: Button is disabled on unsupported pages
- **WHEN** the current tab is on a non-HTTP page (e.g., `chrome://`, `about:blank`)
- **THEN** the plan generation button SHALL be visually disabled
- **THEN** clicking the button SHALL have no effect

#### Scenario: Button is disabled during active generation
- **WHEN** plan generation is in progress
- **THEN** the button SHALL be disabled to prevent duplicate generation requests
