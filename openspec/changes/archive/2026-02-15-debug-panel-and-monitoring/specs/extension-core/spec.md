## ADDED Requirements

### Requirement: withRetry utility provides exponential backoff for async operations
The system SHALL provide a `withRetry<T>(fn, options?)` utility function in `src/infra/retry.ts` that wraps an async function with configurable retry logic and exponential backoff.

#### Scenario: Successful first attempt
- **WHEN** `withRetry(fn)` is called
- **WHEN** `fn()` resolves successfully on the first attempt
- **THEN** `withRetry` SHALL return the result immediately
- **THEN** no delay SHALL be applied

#### Scenario: Transient failure retried with exponential backoff
- **WHEN** `withRetry(fn, { maxAttempts: 3, baseDelayMs: 1000 })` is called
- **WHEN** `fn()` throws a network error on attempts 1 and 2, then succeeds on attempt 3
- **THEN** `withRetry` SHALL wait approximately 1000ms after the first failure
- **THEN** `withRetry` SHALL wait approximately 2000ms after the second failure
- **THEN** it SHALL return the successful result from attempt 3

#### Scenario: All attempts exhausted throws last error
- **WHEN** `withRetry(fn, { maxAttempts: 3 })` is called
- **WHEN** `fn()` throws an error on all 3 attempts
- **THEN** `withRetry` SHALL throw the error from the last attempt

#### Scenario: Delay capped by maxDelayMs
- **WHEN** `withRetry(fn, { maxAttempts: 5, baseDelayMs: 5000, maxDelayMs: 10000 })` is called
- **WHEN** exponential backoff would produce a delay exceeding 10000ms
- **THEN** the delay SHALL be capped at 10000ms

#### Scenario: Default options
- **WHEN** `withRetry(fn)` is called without options
- **THEN** `maxAttempts` SHALL default to 3
- **THEN** `baseDelayMs` SHALL default to 1000
- **THEN** `maxDelayMs` SHALL default to 10000

### Requirement: withRetry default shouldRetry predicate filters retryable errors
The default `shouldRetry` predicate SHALL retry on transient network errors and server errors, but SHALL NOT retry on client errors or abort errors.

#### Scenario: Network error is retried
- **WHEN** `fn()` throws a `TypeError` with message containing "fetch"
- **THEN** `shouldRetry` SHALL return `true`

#### Scenario: HTTP 429 rate limit is retried
- **WHEN** `fn()` throws an error with message containing "429"
- **THEN** `shouldRetry` SHALL return `true`

#### Scenario: HTTP 5xx server error is retried
- **WHEN** `fn()` throws an error with message containing "status 5" (e.g., "status 500", "status 503")
- **THEN** `shouldRetry` SHALL return `true`

#### Scenario: HTTP 4xx client error is not retried
- **WHEN** `fn()` throws an error with message containing "status 401" or "status 400"
- **THEN** `shouldRetry` SHALL return `false`

#### Scenario: AbortError is not retried
- **WHEN** `fn()` throws a `DOMException` with name "AbortError"
- **THEN** `shouldRetry` SHALL return `false`

#### Scenario: Custom shouldRetry overrides default
- **WHEN** `withRetry(fn, { shouldRetry: () => false })` is called
- **THEN** the custom predicate SHALL be used instead of the default

### Requirement: withRetry logs retry attempts
The `withRetry` utility SHALL use `createLogger('infra:retry')` to log each retry attempt and final outcome.

#### Scenario: Retry attempt logged
- **WHEN** `fn()` fails and a retry is scheduled
- **THEN** it SHALL log `log.warn('retrying operation', { attempt, maxAttempts, delayMs, error: errorMessage })`

#### Scenario: All retries exhausted logged
- **WHEN** all retry attempts are exhausted
- **THEN** it SHALL log `log.error('all retry attempts exhausted', { maxAttempts, error: errorMessage })`

### Requirement: LLM requestCompletion wrapped with withRetry
The background handler for `requestCompletion` (non-streaming) SHALL wrap the LLM call with `withRetry` to survive transient failures.

#### Scenario: LLM call retried on network failure
- **WHEN** the `requestCompletion` handler processes a non-streaming request
- **WHEN** the LLM API returns a network error
- **THEN** the request SHALL be retried up to 3 times with exponential backoff

#### Scenario: Streaming requests not wrapped with retry
- **WHEN** the `requestCompletion` handler processes a streaming request (`data.stream === true`)
- **THEN** it SHALL NOT apply `withRetry` (streaming has its own abort/reconnect flow)

### Requirement: Backend network operations wrapped with withRetry
The background handlers for `refreshLicenseFromBackend`, `getCheckoutUrl`, and `getBillingPortalUrl` SHALL wrap their fetch calls with `withRetry`.

#### Scenario: License refresh retried on network failure
- **WHEN** `refreshLicenseFromBackend` makes a fetch call that fails with a network error
- **THEN** the call SHALL be retried up to 3 times with exponential backoff

#### Scenario: Checkout URL fetch retried
- **WHEN** the `getCheckoutUrl` handler's fetch call fails with a transient error
- **THEN** the call SHALL be retried up to 3 times with exponential backoff

#### Scenario: Billing portal URL fetch retried
- **WHEN** the `getBillingPortalUrl` handler's fetch call fails with a transient error
- **THEN** the call SHALL be retried up to 3 times with exponential backoff

### Requirement: Remaining silent catch blocks instrumented with error logging
The 2 remaining silent catch blocks SHALL capture the error parameter and log it.

#### Scenario: Feed signal reporting catch logged
- **WHEN** the feed signal `.catch()` in `src/features/discovery-feed/feed-signals.ts` catches an error
- **THEN** it SHALL log `log.error('feed signal reporting failed', error)` using a `feature:discovery-feed` component tag

#### Scenario: Newtab feed load catch logged
- **WHEN** the newtab `App.tsx` catch block handles a feed load error
- **THEN** it SHALL log `log.error('feed load failed', error)` using a `content:newtab` component tag
- **THEN** it SHALL continue to set the load state to 'error' for the UI
