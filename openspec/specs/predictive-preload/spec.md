## MODIFIED Requirements

### Requirement: "Up Next" bubble UI overlay
The content script SHALL render an "Up Next" floating bubble on whitelisted pages showing the top predicted next page with its pre-generated summary.

#### Scenario: Bubble appears with prediction
- **WHEN** a next-page prediction is available with confidence >0.6
- **THEN** the content script SHALL render a floating bubble in the bottom-right corner inside the Shadow DOM
- **THEN** the bubble SHALL display the predicted page title and a 1-2 sentence summary

#### Scenario: Clicking the bubble opens the predicted page in a background tab
- **WHEN** the user clicks the "Up Next" bubble
- **THEN** the system SHALL call `sendMessage('openBackgroundTab', { url })` with the predicted URL
- **THEN** the predicted page SHALL open in a new tab with `active: false`
- **THEN** the user's current page SHALL remain focused and unaffected

#### Scenario: Bubble can be dismissed
- **WHEN** the user dismisses the bubble (click X or swipe)
- **THEN** the bubble SHALL hide for the remainder of the current page session
- **THEN** the dismissal SHALL be recorded as a negative feedback signal

#### Scenario: Bubble does not interfere with page content
- **WHEN** the bubble is rendered
- **THEN** it SHALL be contained within a Shadow DOM to prevent style conflicts
- **THEN** it SHALL be positioned with a fixed overlay that does not shift page layout
