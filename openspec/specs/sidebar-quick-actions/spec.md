## ADDED Requirements

### Requirement: Quick-action buttons in sidebar empty state
The side panel SHALL display a set of predefined quick-action buttons when the chat history is empty, allowing users to trigger common tasks with a single click.

#### Scenario: Quick-action buttons shown in empty state
- **WHEN** the side panel opens with no chat messages (`messages.length === 0`)
- **THEN** the empty state SHALL display quick-action buttons instead of only the static "Type a command" text

#### Scenario: Quick-action buttons are hidden when messages exist
- **WHEN** the chat has one or more messages
- **THEN** the quick-action buttons SHALL NOT be displayed

#### Scenario: Clicking a quick-action button sends the predefined prompt
- **WHEN** the user clicks a quick-action button (e.g., "Summarize this page")
- **THEN** the button's predefined prompt text SHALL be sent via `ctrl.sendMessage()` as if the user had typed it
- **THEN** the chat SHALL transition to the active message view with the user's prompt and streaming assistant response

#### Scenario: Default quick actions provided
- **WHEN** the side panel renders the empty state
- **THEN** the following quick-action buttons SHALL be available:
  - "Summarize this page"
  - "Extract key points"
  - "Find all links"
  - "Translate this page"

#### Scenario: Quick-action buttons disabled during streaming
- **WHEN** the chat controller is in a streaming state (`isStreaming === true`)
- **THEN** the quick-action buttons SHALL be disabled and not respond to clicks
