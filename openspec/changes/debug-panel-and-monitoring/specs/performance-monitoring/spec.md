## ADDED Requirements

### Requirement: PerformanceMetric type defines timing record structure
The system SHALL define a `PerformanceMetric` interface representing a single timed operation.

#### Scenario: PerformanceMetric fields
- **WHEN** a `PerformanceMetric` entry is created
- **THEN** it SHALL include `operation` (string), `durationMs` (number), `timestamp` (number), and optional `metadata` (Record<string, unknown>)

### Requirement: Session storage ring buffer for performance metrics
The storage layer SHALL define a `session:performanceMetrics` item of type `PerformanceMetric[]` with a fallback of `[]`. The ring buffer SHALL cap at 200 entries.

#### Scenario: performanceMetrics storage item defined
- **WHEN** the storage module is loaded
- **THEN** `session:performanceMetrics` SHALL be defined via `storage.defineItem<PerformanceMetric[]>` with `fallback: []`

#### Scenario: Ring buffer caps at 200 entries
- **WHEN** the `session:performanceMetrics` array contains 200 entries
- **WHEN** a new metric is appended
- **THEN** the oldest entry SHALL be removed to maintain a maximum of 200 entries

#### Scenario: Session storage clears on browser close
- **WHEN** the browser session ends
- **THEN** all entries in `session:performanceMetrics` SHALL be cleared automatically

### Requirement: measureAsync utility records operation duration
The `measureAsync` function SHALL wrap an async function, measure its execution time using `performance.now()`, record the result to the `session:performanceMetrics` ring buffer, and return the original function's result.

#### Scenario: Successful operation timed and recorded
- **WHEN** `measureAsync('llm:completion', fn, { featureId: 'web-summaries' })` is called
- **WHEN** `fn()` resolves successfully after 350ms
- **THEN** `measureAsync` SHALL return the result of `fn()`
- **THEN** a `PerformanceMetric` entry SHALL be appended with `operation: 'llm:completion'`, `durationMs` approximately 350, `metadata: { featureId: 'web-summaries' }`, and current timestamp

#### Scenario: Failed operation still recorded
- **WHEN** `measureAsync('llm:completion', fn)` is called
- **WHEN** `fn()` rejects with an error after 200ms
- **THEN** `measureAsync` SHALL re-throw the error
- **THEN** a `PerformanceMetric` entry SHALL still be appended with the recorded duration

#### Scenario: Performance metrics use debounced flush
- **WHEN** multiple `measureAsync` calls complete in rapid succession
- **THEN** the ring buffer writes SHALL be debounced (batched) to avoid excessive storage writes

### Requirement: LLM completion calls are instrumented with performance timing
The background handler for `requestCompletion` SHALL wrap LLM calls with `measureAsync` to record latency.

#### Scenario: Sync LLM completion timed
- **WHEN** the `requestCompletion` handler processes a non-streaming request
- **THEN** it SHALL wrap the `deps.requestCompletion(data)` call with `measureAsync('llm:completion', ..., { featureId: data.featureId })`

#### Scenario: Streaming LLM session timed
- **WHEN** the stream handler creates an LLM streaming session
- **THEN** it SHALL record a `PerformanceMetric` with operation `llm:stream` when the stream's `done` promise resolves, measuring total stream duration

### Requirement: Content script bootstrap is instrumented with performance timing
The content script bootstrap flow SHALL record timing for the full bootstrap and for feature activation.

#### Scenario: Full bootstrap timed
- **WHEN** `bootstrapContentScript()` executes on a whitelisted, non-muted domain
- **THEN** the total execution time SHALL be recorded as a `PerformanceMetric` with operation `bootstrap:total` and metadata `{ domain }`

#### Scenario: Feature activation timed
- **WHEN** `bootstrapContentScript()` calls `registry.activateAll()`
- **THEN** the activation duration SHALL be recorded as a `PerformanceMetric` with operation `bootstrap:activateAll` and metadata `{ domain, featureCount }`

### Requirement: Recommendation pipeline is instrumented with performance timing
The background handler for `getRecommendations` SHALL wrap the recommendation pipeline with `measureAsync`.

#### Scenario: Recommendation pipeline timed
- **WHEN** the `getRecommendations` handler processes a request
- **THEN** it SHALL wrap `deps.getRecommendations(data)` with `measureAsync('recommendation:pipeline', ...)`
