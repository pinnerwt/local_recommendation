## ADDED Requirements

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
