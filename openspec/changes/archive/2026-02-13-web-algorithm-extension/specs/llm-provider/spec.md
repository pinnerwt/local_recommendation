## ADDED Requirements

### Requirement: OpenAI-compatible API client with configurable endpoint
The extension SHALL provide an LLM client that communicates with any OpenAI-compatible API. The client SHALL be configured with three user-provided values: `url` (API base URL), `apiKey` (authentication key), and `model` (model identifier).

#### Scenario: Client sends chat completion request
- **WHEN** a feature requests an LLM completion with a prompt
- **THEN** the client SHALL send a POST request to `{url}/chat/completions` with the configured `model`, provided messages, and the `apiKey` in the Authorization header

#### Scenario: Client validates configuration before first request
- **WHEN** the LLM client is initialized with a new configuration
- **THEN** it SHALL validate that `url`, `apiKey`, and `model` are non-empty strings
- **THEN** it SHALL return a configuration error if any field is missing

### Requirement: Streaming responses via fetch + ReadableStream
The LLM client SHALL support streaming responses using the Fetch API with `ReadableStream` for real-time token delivery. Streaming SHALL run in the offscreen document.

#### Scenario: Streaming completion returns incremental tokens
- **WHEN** a streaming completion request is made
- **THEN** the client SHALL set `stream: true` in the request body
- **THEN** the client SHALL parse SSE lines from the response stream and emit each content delta

#### Scenario: Stream is cancelable mid-response
- **WHEN** a cancel signal is received for an active stream
- **THEN** the client SHALL abort the fetch request via AbortController
- **THEN** partial results collected so far SHALL be retained

#### Scenario: Stream handles connection errors gracefully
- **WHEN** the API connection drops during streaming
- **THEN** the client SHALL emit an error event with the partial response accumulated so far
- **THEN** the client SHALL NOT retry automatically (retry is the caller's responsibility)

### Requirement: Token counting and tracking
The extension SHALL count tokens for both input and output of LLM requests using a tiktoken-compatible tokenizer. Token usage SHALL be tracked per feature and persisted.

#### Scenario: Tokens are counted per request
- **WHEN** an LLM request completes (streaming or non-streaming)
- **THEN** the system SHALL record input token count, output token count, and the requesting feature ID

#### Scenario: Token usage is persisted and queryable
- **WHEN** the settings page queries token usage
- **THEN** the system SHALL return aggregated token counts grouped by feature and time period

### Requirement: Prompt response caching
The extension SHALL cache LLM responses keyed by a hash of the prompt messages. Cached responses SHALL be served without making an API call.

#### Scenario: Identical prompt returns cached response
- **WHEN** a completion request matches a previously cached prompt hash
- **THEN** the client SHALL return the cached response without making an API call
- **THEN** the response SHALL be marked as `fromCache: true`

#### Scenario: Cache entries expire after a configurable TTL
- **WHEN** a cached response is older than the configured TTL
- **THEN** the client SHALL treat it as a cache miss and make a fresh API call

### Requirement: Declarative extraction plan generation and caching
The LLM SHALL generate declarative extraction plans (JSON configs with CSS selectors and transform rules) for domains. Plans SHALL be cached in IndexedDB keyed by domain.

#### Scenario: First visit to a domain generates an extraction plan
- **WHEN** a whitelisted domain has no cached extraction plan
- **THEN** the system SHALL send the page's DOM structure to the LLM with a structured output request
- **THEN** the LLM SHALL return a JSON extraction plan matching the defined schema
- **THEN** the plan SHALL be stored in IndexedDB keyed by domain

#### Scenario: Subsequent visits use cached extraction plan
- **WHEN** a whitelisted domain has a cached extraction plan
- **THEN** the system SHALL use the cached plan without making an LLM call

#### Scenario: Extraction plan can be manually edited
- **WHEN** the user edits an extraction plan via the settings page
- **THEN** the modified plan SHALL replace the cached version
- **THEN** subsequent visits to that domain SHALL use the edited plan

### Requirement: Batched chunk forwarding for streaming
Streaming LLM responses SHALL be forwarded from the offscreen document to the requesting context in batched deltas at 50-150ms intervals, not per-token.

#### Scenario: Chunks are batched before forwarding
- **WHEN** the LLM streams tokens to the offscreen document
- **THEN** tokens SHALL be accumulated in a buffer
- **THEN** the buffer SHALL be flushed to the requesting context every 50-150ms

#### Scenario: Final chunk flushes remaining buffer
- **WHEN** the LLM stream completes
- **THEN** any remaining tokens in the buffer SHALL be flushed immediately
- **THEN** a completion signal SHALL be sent to the requesting context
