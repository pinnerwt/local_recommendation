## ADDED Requirements

### Requirement: Chat messages can modify ExtractionPlan fields
The sidebar chat SHALL support natural language requests to modify the current domain's ExtractionPlan. The browser-agent LLM SHALL interpret edit requests and return an updated plan as a tagged JSON code block in its response.

#### Scenario: User requests a plan field change via chat
- **WHEN** the user sends a chat message requesting a plan modification (e.g., "change primaryLinkSelector to .titleline > a")
- **WHEN** an ExtractionPlan exists for the current domain
- **THEN** the LLM SHALL respond with the updated plan field(s) in a JSON code block tagged `extraction-plan`
- **THEN** the response SHALL include natural language explanation of the change

#### Scenario: User requests adding to stripSelectors via chat
- **WHEN** the user sends a chat message like "add .nav-links to strip selectors"
- **THEN** the LLM SHALL return an `extraction-plan` code block with the updated `stripSelectors` array containing the new entry appended to existing entries

#### Scenario: LLM has access to current plan in system prompt
- **WHEN** the browser-agent stream builds the system prompt for the LLM
- **WHEN** an ExtractionPlan exists for the current tab's domain
- **THEN** the system prompt SHALL include the current plan as JSON context
- **THEN** the system prompt SHALL instruct the LLM to respond with an `extraction-plan` tagged code block when the user requests plan modifications

#### Scenario: Chat works normally when no plan context is relevant
- **WHEN** the user sends a chat message unrelated to extraction plan editing
- **THEN** the LLM SHALL respond normally without including plan JSON
- **THEN** existing chat functionality SHALL be unaffected

### Requirement: "Apply changes" action for plan updates in chat
The chat UI SHALL detect `extraction-plan` tagged JSON code blocks in assistant responses and render an "Apply changes" button that saves the updated plan to the cache.

#### Scenario: Apply button appears for plan update responses
- **WHEN** an assistant message contains a JSON code block tagged `extraction-plan`
- **THEN** the chat UI SHALL render an "Apply changes" button below the code block

#### Scenario: Clicking Apply saves the updated plan
- **WHEN** the user clicks the "Apply changes" button
- **THEN** the system SHALL parse the JSON from the code block
- **THEN** the system SHALL merge the parsed fields with the existing cached plan for the domain
- **THEN** the merged plan SHALL be saved via the background `cacheExtractionPlan` handler
- **THEN** the button SHALL change to "Applied" with a checkmark and become disabled

#### Scenario: Apply button shows error for invalid JSON
- **WHEN** the user clicks "Apply changes"
- **WHEN** the JSON in the code block is malformed or missing required fields
- **THEN** the button SHALL display an error message (e.g., "Invalid plan format")
- **THEN** the button SHALL remain clickable for retry after the user asks the LLM to fix it

#### Scenario: Visualizer refreshes after plan is applied
- **WHEN** the user clicks "Apply changes" and the plan is saved successfully
- **WHEN** the extraction plan visualizer is currently active
- **THEN** the visualizer SHALL refresh its overlays to reflect the updated plan selectors
