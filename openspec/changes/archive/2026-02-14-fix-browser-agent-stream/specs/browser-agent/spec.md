## MODIFIED Requirements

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
