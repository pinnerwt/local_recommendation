## ADDED Requirements

### Requirement: Options page renders all configuration sections
The options page SHALL compose and render all six configuration sections (LLM config, feature toggles, domain whitelist, breathing light color, extraction plans, token usage) as interactive form sections within a single scrollable page.

#### Scenario: Options page loads with all sections visible
- **WHEN** the user opens the extension options page
- **THEN** all six configuration sections SHALL be rendered with their current persisted state
- **THEN** each section SHALL be independently collapsible

#### Scenario: Options page saves changes via messaging
- **WHEN** the user modifies a setting in any section
- **THEN** the change SHALL be persisted to storage via `sendMessage()` RPC to the background service worker
- **THEN** a confirmation indicator SHALL appear briefly

### Requirement: New Tab page renders discovery feed with Micro-Insight cards
The new tab page SHALL render a vertically-scrollable feed of Micro-Insight cards sourced from the recommendation engine, with infinite scroll pagination.

#### Scenario: Feed loads on new tab open
- **WHEN** the user opens a new tab
- **THEN** the discovery feed SHALL request recommendations via `sendMessage('getRecommendations', ...)`
- **THEN** cards SHALL render with title, insight snippet, domain, date, and relevance tag

#### Scenario: Feed supports infinite scroll
- **WHEN** the user scrolls to the bottom of the visible cards
- **THEN** the next page of cards SHALL load using `getPage()` pagination
- **THEN** new cards SHALL animate into view

#### Scenario: Feed reports interaction signals
- **WHEN** the user clicks a card
- **THEN** a positive signal SHALL be reported via `FeedSignalReporter`
- **WHEN** the user scrolls past a card without clicking
- **THEN** a negative signal SHALL be reported

### Requirement: Side panel renders browser agent chat interface
The side panel SHALL render a chat interface with message history, text input, and task execution progress display.

#### Scenario: Chat loads with session history
- **WHEN** the user opens the side panel
- **THEN** the chat SHALL load any existing session messages via `ChatState.load()`
- **THEN** messages SHALL be displayed with role-based alignment (user right, assistant left)

#### Scenario: User sends a message and receives streamed response
- **WHEN** the user types a message and submits
- **THEN** the message SHALL appear in the chat history
- **THEN** an LLM response SHALL stream in via `createStreamPort('browser-agent-stream')`
- **THEN** chunks SHALL append to the assistant message as they arrive

#### Scenario: Actionable commands show task execution steps
- **WHEN** the user issues a multi-step command (e.g., "Find and summarize...")
- **THEN** the system SHALL display parsed task steps with status badges (pending, running, done, failed)
- **THEN** the user SHALL be able to cancel execution at any step

### Requirement: Content filter mount wires logic to DOM sections
The content filter feature module `mount()` SHALL query page sections, score them, and apply visual dimming or highlighting.

#### Scenario: Low-value sections are visually dimmed
- **WHEN** the content filter activates on a whitelisted page
- **THEN** page sections with relevance score below 30 SHALL have `opacity: 0.3` applied
- **THEN** dimmed sections SHALL be restorable by clicking on them

#### Scenario: High-value sections are highlighted
- **WHEN** a page section scores above 80 for relevance
- **THEN** a left-border accent SHALL be applied to that section
- **THEN** hovering SHALL show a tooltip with the relevance reason

#### Scenario: New sections are scored via MutationObserver
- **WHEN** new content sections are dynamically added to the page
- **THEN** the MutationObserver SHALL detect them and trigger scoring
- **THEN** dimming or highlighting SHALL be applied based on scores

### Requirement: Intent labeling mount injects color-coded badges on link-heavy pages
The intent labeling feature module `mount()` SHALL detect link-heavy pages and inject relevance badges next to each link.

#### Scenario: Badges appear on qualifying pages
- **WHEN** the intent labeling feature activates on a page with >10 links in the main content
- **THEN** a colored badge SHALL be injected after each anchor element
- **THEN** badges SHALL initially appear grey while scores are pending

#### Scenario: Badges update progressively as scores arrive
- **WHEN** batched LLM scoring returns results
- **THEN** badges SHALL update from grey to green (≥0.7), yellow (≥0.4), or red (<0.4)
- **THEN** badge tooltips SHALL display the relevance reason

### Requirement: Temporal routines wire to background job scheduler
The temporal routines feature SHALL register a periodic background job that checks for upcoming routines and triggers workspace preparation and concierge notifications.

#### Scenario: Periodic job detects upcoming routine
- **WHEN** a temporal pattern with confidence >0.8 is within 5 minutes of its time slot
- **THEN** the background job SHALL call `WorkspacePreparer.prepareForRoutine()` to open predicted tabs

#### Scenario: Concierge sends morning briefing notification
- **WHEN** a morning routine's time slot begins
- **THEN** `DigitalConcierge.morningBriefing()` SHALL send a browser notification

### Requirement: Background handlers implement all RPC endpoints
The background service worker SHALL handle all message types defined in the protocol map, including LLM completion forwarding, recommendation fetching, signal reporting, extraction plan management, and token usage queries.

#### Scenario: requestCompletion forwards to LLM client
- **WHEN** a content script sends `requestCompletion` with messages and feature ID
- **THEN** the background handler SHALL instantiate `OpenAiCompatibleClient` with stored config
- **THEN** the response SHALL be returned (or streamed via port) to the caller

#### Scenario: getRecommendations returns personalized feed items
- **WHEN** `getRecommendations` is called with a browsing context
- **THEN** the background handler SHALL run the recommendation pipeline
- **THEN** scored and filtered recommendations SHALL be returned

#### Scenario: reportSignal stores browsing signal
- **WHEN** `reportSignal` is called with a user signal
- **THEN** the background handler SHALL store the signal and update user embedding periodically

### Requirement: Offscreen document bootstraps LLM and recommendation pipeline
The offscreen document SHALL initialize the LLM client, job queue consumer, and recommendation engine pipeline, exposing them for background service worker RPC.

#### Scenario: Offscreen initializes LLM client from stored config
- **WHEN** the offscreen document loads
- **THEN** it SHALL read LLM config from storage and instantiate `OpenAiCompatibleClient`

#### Scenario: Offscreen processes recommendation pipeline jobs
- **WHEN** the background triggers a recommendation pipeline run
- **THEN** the offscreen document SHALL execute the three-stage pipeline (candidates → scoring → filtering)
- **THEN** results SHALL be returned to the background service worker
