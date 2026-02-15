## ADDED Requirements

### Requirement: Per-store retention policies
The system SHALL enforce configurable retention policies for each IndexedDB object store. Retention policies define the maximum age of records before they become eligible for cleanup.

#### Scenario: Signals are retained for 90 days
- **WHEN** a signal record's `timestamp` is older than 90 days
- **THEN** it SHALL be eligible for deletion during the next cleanup cycle

#### Scenario: Page summaries are retained for 30 days
- **WHEN** a page summary record has not been accessed or updated in 30 days
- **THEN** it SHALL be eligible for deletion during the next cleanup cycle

#### Scenario: Feedback entries are retained for 60 days
- **WHEN** a feedback record's `timestamp` is older than 60 days
- **THEN** it SHALL be eligible for deletion during the next cleanup cycle

#### Scenario: Temporal patterns are retained for 30 days
- **WHEN** a temporal pattern record has not been refreshed in 30 days
- **THEN** it SHALL be eligible for deletion during the next cleanup cycle

#### Scenario: History entries are retained for 180 days
- **WHEN** a history entry's `lastVisit` is older than 180 days
- **THEN** it SHALL be eligible for deletion during the next cleanup cycle

#### Scenario: Embeddings keep only the latest 5 versions
- **WHEN** the `embeddings` store contains more than 5 versions
- **THEN** all versions except the 5 most recent SHALL be eligible for deletion

### Requirement: Scheduled cleanup via chrome.alarms
The system SHALL register a `chrome.alarms` alarm named `memory-cleanup` that triggers periodic data cleanup according to retention policies.

#### Scenario: Cleanup alarm is registered on extension startup
- **WHEN** the background service worker starts
- **THEN** the system SHALL create a `memory-cleanup` alarm with `periodInMinutes: 360` (every 6 hours)

#### Scenario: Cleanup processes each store sequentially
- **WHEN** the `memory-cleanup` alarm fires
- **THEN** the system SHALL iterate through each object store
- **THEN** for each store, records exceeding the retention policy SHALL be deleted in batches of 500
- **THEN** each batch SHALL be a separate transaction to avoid blocking

#### Scenario: Cleanup logs its activity
- **WHEN** the cleanup job runs
- **THEN** it SHALL log the number of records deleted per store using the `memory:cleanup` component tag
- **THEN** it SHALL log the total duration of the cleanup cycle

#### Scenario: Cleanup does not run during active recommendation pipeline
- **WHEN** the `memory-cleanup` alarm fires and a recommendation pipeline job is in progress
- **THEN** the cleanup SHALL be deferred until the next alarm cycle

### Requirement: Storage quota monitoring
The system SHALL monitor IndexedDB storage usage and report quota utilization. The system SHALL use the `navigator.storage.estimate()` API.

#### Scenario: Quota is checked after each cleanup cycle
- **WHEN** the cleanup job completes
- **THEN** the system SHALL call `navigator.storage.estimate()` to get `usage` and `quota`
- **THEN** the utilization percentage SHALL be logged with the `memory:quota` component tag

#### Scenario: Warning at 70% utilization
- **WHEN** storage utilization exceeds 70%
- **THEN** the system SHALL log a warning with the `memory:quota` component tag
- **THEN** the system SHALL reduce retention periods by 50% for the next cleanup cycle

#### Scenario: Critical at 90% utilization
- **WHEN** storage utilization exceeds 90%
- **THEN** the system SHALL immediately trigger an emergency cleanup
- **THEN** the emergency cleanup SHALL delete the oldest 25% of records from the largest store
- **THEN** the system SHALL log an error with the `memory:quota` component tag

### Requirement: Graceful degradation when storage is exhausted
The system SHALL continue operating when IndexedDB writes fail due to quota limits, falling back to in-memory buffers and chrome.storage.

#### Scenario: Write failure triggers fallback mode
- **WHEN** an IndexedDB write fails with a `QuotaExceededError`
- **THEN** the system SHALL buffer the write in memory
- **THEN** the system SHALL trigger an immediate cleanup cycle
- **THEN** after cleanup, the system SHALL retry flushing the memory buffer to IndexedDB

#### Scenario: Fallback mode is temporary
- **WHEN** the system enters fallback mode
- **THEN** it SHALL attempt to flush the memory buffer every 5 minutes
- **THEN** once a flush succeeds, the system SHALL exit fallback mode

#### Scenario: Memory buffer is bounded
- **WHEN** the in-memory fallback buffer exceeds 1000 records
- **THEN** the system SHALL drop the oldest records from the buffer
- **THEN** the system SHALL log a warning that data is being lost
