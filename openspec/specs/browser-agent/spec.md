## ADDED Requirements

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

### Requirement: Multi-step task execution pipeline
The browser agent SHALL decompose natural language commands into a sequence of concrete steps (search → filter → synthesize → integrate) and execute them with user visibility into progress.

#### Scenario: Multi-step task shows progress
- **WHEN** the agent executes a multi-step task
- **THEN** each step SHALL be displayed in the chat with its status (pending, running, done, failed)
- **THEN** the user SHALL be able to cancel the task at any step

#### Scenario: Task steps can include browsing actions
- **WHEN** a step requires navigating to a URL, extracting content, or interacting with a page
- **THEN** the agent SHALL use the content extraction and tab management capabilities to perform the action
- **THEN** results from each step SHALL feed into subsequent steps

#### Scenario: Failed step halts execution with explanation
- **WHEN** a step in the task pipeline fails
- **THEN** the agent SHALL halt execution
- **THEN** the agent SHALL display the error and suggest alternatives or retry options

### Requirement: External service API integrations
The browser agent SHALL support integrations with external services (e.g., Notion, Google Docs) via configurable API connections for "integrate" actions.

#### Scenario: Notion integration saves content
- **WHEN** the user's command includes saving content to Notion
- **WHEN** a Notion API key is configured in settings
- **THEN** the agent SHALL create or append to a Notion page with the synthesized content

#### Scenario: Missing API key prompts configuration
- **WHEN** a task step requires an external service API that is not configured
- **THEN** the agent SHALL inform the user and link to the settings page for configuration

#### Scenario: API integrations are extensible
- **WHEN** a new external service needs to be added
- **THEN** the integration system SHALL support adding services via a standardized adapter interface (url, auth method, request format)

### Requirement: Agent uses LLM for planning and synthesis
The browser agent SHALL use the configured LLM for intent parsing, step planning, content synthesis, and response generation. The background script SHALL handle streaming port connections from the sidepanel and pipe LLM responses back through the port.

#### Scenario: LLM streaming for long responses
- **WHEN** the agent generates a synthesis or summary
- **THEN** the response SHALL stream into the chat interface using batched chunk forwarding

#### Scenario: Agent context includes current page
- **WHEN** the user issues a command
- **THEN** the agent SHALL include the current active tab's URL and extracted content as context for the LLM

#### Scenario: Background handles stream port connections
- **WHEN** the sidepanel connects a port named `browser-agent-stream` and sends a message with `{ messages, featureId }`
- **THEN** the background script SHALL create an LLM streaming session using the current LLM configuration
- **THEN** the background script SHALL forward each chunk as `{ type: 'chunk', data: <text> }` through the port
- **THEN** the background script SHALL send `{ type: 'done' }` when the stream completes

#### Scenario: LLM error propagates to chat UI
- **WHEN** the LLM streaming session encounters an error (network failure, API rejection, malformed response)
- **THEN** the background script SHALL send `{ type: 'error', data: <error message> }` through the port
- **THEN** the sidepanel SHALL display the error message in the assistant bubble and stop the streaming indicator

#### Scenario: Invalid LLM config returns immediate error
- **WHEN** the sidepanel sends a stream request and the LLM configuration is missing or invalid (empty URL, API key, or model)
- **THEN** the background script SHALL immediately send `{ type: 'error', data: 'LLM not configured. Please set your API key, URL, and model in Settings.' }` through the port
- **THEN** the background script SHALL send `{ type: 'done' }` to finalize the stream

#### Scenario: Port disconnect cancels in-flight LLM request
- **WHEN** the sidepanel port disconnects while an LLM streaming session is active (user closes panel, navigates away)
- **THEN** the background script SHALL cancel the in-flight LLM request via the stream session's cancel mechanism
- **THEN** no further messages SHALL be sent through the disconnected port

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

### Requirement: Chat controller logs stream lifecycle events
The chat controller SHALL log stream lifecycle events using the `sidebar:chat` component tag, covering message send, stream start, stream completion, and stream errors.

#### Scenario: User message sent logged
- **WHEN** `sendMessage()` is called with non-empty text
- **THEN** it SHALL log `log.info('user message sent', { length: text.length })`

#### Scenario: Stream started logged
- **WHEN** the chat controller creates a stream connection and sends the LLM request
- **THEN** it SHALL log `log.info('stream started', { messageCount: messagesForLlm.length })`

#### Scenario: Stream completed logged
- **WHEN** the stream's `onDone` callback fires
- **THEN** it SHALL log `log.info('stream completed', { responseLength: accumulated.length })`

#### Scenario: Stream error logged
- **WHEN** the stream's `onError` callback fires with an error string
- **THEN** it SHALL log `log.error('stream error', { error: err })`

#### Scenario: Stream cancelled logged
- **WHEN** `cancelExecution()` is called while a stream is active
- **THEN** it SHALL log `log.info('stream cancelled by user')`

### Requirement: Domain state resolution logs transitions
The side panel's domain state resolution SHALL log state transitions using the `sidebar:domain` component tag.

#### Scenario: Domain resolution started logged
- **WHEN** `loadDomainState()` begins execution
- **THEN** it SHALL log `log.debug('resolving domain state')`

#### Scenario: Domain resolved successfully logged
- **WHEN** `loadDomainState()` successfully resolves a domain
- **THEN** it SHALL log `log.debug('domain resolved', { domain: hostname, whitelisted, muted })`

#### Scenario: Unsupported page logged
- **WHEN** `loadDomainState()` detects a non-http/https URL
- **THEN** it SHALL log `log.debug('unsupported page', { url: tab.url })`

#### Scenario: No tab detected logged
- **WHEN** `loadDomainState()` receives no active tab
- **THEN** it SHALL log `log.debug('no active tab detected')`

#### Scenario: Domain resolution error logged
- **WHEN** `loadDomainState()` catches an error during resolution
- **THEN** it SHALL log `log.error('domain resolution failed', error)`

#### Scenario: URL parse error logged
- **WHEN** `loadDomainState()` catches a URL parse error
- **THEN** it SHALL log `log.debug('URL parse failed, treating as unsupported')`

### Requirement: Background stream handler logs connection lifecycle
The background stream handler SHALL log stream port connection lifecycle events using the `bg:stream` component tag.

#### Scenario: Stream request received logged
- **WHEN** `handleStreamRequest()` begins processing a stream port message
- **THEN** it SHALL log `log.info('stream request received', { featureId: msg.featureId })`

#### Scenario: LLM config invalid logged
- **WHEN** `validateLlmConfig()` returns false
- **THEN** it SHALL log `log.warn('LLM not configured, rejecting stream request')`

#### Scenario: Page context attached logged
- **WHEN** `fetchPageContent()` successfully retrieves page content for the stream context
- **THEN** it SHALL log `log.debug('page context attached', { url: pageContent.url, contentLength: pageContent.content.length })`

#### Scenario: Port disconnect logged
- **WHEN** the stream port disconnects (panel closed or navigation)
- **THEN** it SHALL log `log.info('stream port disconnected, cancelling session')`

#### Scenario: Stream handler error logged
- **WHEN** `handleStreamRequest()` catches a top-level error
- **THEN** it SHALL log `log.error('stream handler failed', error)`
