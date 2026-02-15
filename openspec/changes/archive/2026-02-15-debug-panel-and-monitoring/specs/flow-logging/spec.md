## ADDED Requirements

### Requirement: LLM history ring buffer tracks request/response pairs
The storage layer SHALL define a `session:llmHistory` item of type `LlmHistoryEntry[]` with a fallback of `[]`. The ring buffer SHALL cap at 100 entries.

#### Scenario: llmHistory storage item defined
- **WHEN** the storage module is loaded
- **THEN** `session:llmHistory` SHALL be defined via `storage.defineItem<LlmHistoryEntry[]>` with `fallback: []`

#### Scenario: Ring buffer caps at 100 entries
- **WHEN** the `session:llmHistory` array contains 100 entries
- **WHEN** a new entry is appended
- **THEN** the oldest entry SHALL be removed to maintain a maximum of 100 entries

#### Scenario: Session storage clears on browser close
- **WHEN** the browser session ends
- **THEN** all entries in `session:llmHistory` SHALL be cleared automatically

### Requirement: LlmHistoryEntry type captures request, response, and diagnostics
The system SHALL define an `LlmHistoryEntry` interface capturing the full context of an LLM call for debugging.

#### Scenario: LlmHistoryEntry fields for successful call
- **WHEN** an LLM completion succeeds
- **THEN** the entry SHALL include: `featureId` (string), `model` (string), `messages` (array of role/content pairs truncated to 200 chars each), `response` (string truncated to 500 chars), `inputTokens` (number), `outputTokens` (number), `durationMs` (number), `timestamp` (number), `retryCount` (number, 0 for first-try success)

#### Scenario: LlmHistoryEntry fields for failed call
- **WHEN** an LLM completion fails after all retry attempts
- **THEN** the entry SHALL include all fields above plus `error` (string containing the error message)
- **THEN** `response` SHALL be an empty string
- **THEN** `retryCount` SHALL reflect the number of attempts made

### Requirement: LLM completion handler records history entries
The background handler for `requestCompletion` SHALL append an `LlmHistoryEntry` to `session:llmHistory` after each LLM call (success or failure).

#### Scenario: Successful completion recorded
- **WHEN** the `requestCompletion` handler completes a non-streaming LLM request successfully
- **THEN** it SHALL append an `LlmHistoryEntry` to the ring buffer with the request messages (truncated), response (truncated), token counts, duration, model, feature ID, retry count, and timestamp

#### Scenario: Failed completion recorded
- **WHEN** the `requestCompletion` handler fails after retries
- **THEN** it SHALL append an `LlmHistoryEntry` with the error message, empty response, and the total retry count

#### Scenario: Message content truncation
- **WHEN** a message's content exceeds 200 characters
- **THEN** it SHALL be truncated to 200 characters with "..." appended in the history entry
- **WHEN** the response exceeds 500 characters
- **THEN** it SHALL be truncated to 500 characters with "..." appended in the history entry

### Requirement: Performance metrics storage item defined in storage layer
The storage layer SHALL define a `session:performanceMetrics` item alongside the existing storage definitions in `src/infra/storage/settings.ts`.

#### Scenario: performanceMetrics storage item co-located with other storage items
- **WHEN** the storage module is loaded
- **THEN** `session:performanceMetrics` SHALL be accessible from `src/infra/storage/settings.ts`
- **THEN** it SHALL follow the same `storage.defineItem` pattern as `session:debugLogs`
