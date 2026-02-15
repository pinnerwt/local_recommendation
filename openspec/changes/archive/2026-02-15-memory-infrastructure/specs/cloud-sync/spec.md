## ADDED Requirements

### Requirement: Incremental sync protocol
The system SHALL implement an incremental sync protocol that pushes local IndexedDB changes to the backend and pulls remote changes to the local database. Sync SHALL use change timestamps to minimize data transfer.

#### Scenario: Sync pushes records changed since last sync
- **WHEN** a sync cycle runs
- **THEN** the system SHALL query each syncable store for records with `updatedAt > lastSyncTimestamp`
- **THEN** the system SHALL send those records to the backend `POST /api/v1/sync/push` endpoint
- **THEN** on successful response, the system SHALL update `lastSyncTimestamp` to the current time

#### Scenario: Sync pulls remote changes
- **WHEN** a sync cycle runs after pushing
- **THEN** the system SHALL call `GET /api/v1/sync/pull?since={lastPullTimestamp}` to retrieve records changed on other devices
- **THEN** received records SHALL be merged into local IndexedDB using the conflict resolution strategy
- **THEN** `lastPullTimestamp` SHALL be updated to the server-provided timestamp

#### Scenario: Sync metadata is persisted in chrome.storage
- **WHEN** a sync cycle completes
- **THEN** `lastSyncTimestamp` and `lastPullTimestamp` SHALL be stored in `local:syncMetadata`
- **THEN** sync metadata SHALL survive extension restarts

### Requirement: Syncable data scope
Only specific data types SHALL be synced. Settings and ephemeral data SHALL remain local-only.

#### Scenario: Synced stores include user-generated data
- **WHEN** sync runs
- **THEN** it SHALL sync these stores: `history`, `feedback`, `embeddings`
- **THEN** it SHALL NOT sync: `signals` (too high volume), `pageSummaries` (regenerable), `temporalPatterns` (derived from signals)

#### Scenario: Settings remain local-only
- **WHEN** sync runs
- **THEN** chrome.storage items (LLM config, feature toggles, domain lists, breathing light) SHALL NOT be synced

### Requirement: Conflict resolution
The system SHALL resolve conflicts when the same record has been modified on multiple devices between sync cycles.

#### Scenario: Last-write-wins for history entries
- **WHEN** a history entry with the same URL exists both locally and in the pull response
- **WHEN** both have been modified since the last sync
- **THEN** the record with the later `updatedAt` timestamp SHALL win
- **THEN** the losing record SHALL be discarded

#### Scenario: Merge strategy for feedback entries
- **WHEN** feedback entries conflict
- **THEN** both entries SHALL be kept (feedback is append-only)
- **THEN** duplicate detection SHALL use `url + timestamp + type` as the dedup key

#### Scenario: Vector merge for embeddings
- **WHEN** the same embedding version exists locally and remotely with different vectors
- **THEN** the system SHALL merge the vectors by averaging the topic weights
- **THEN** `signalCount` SHALL be summed from both versions

### Requirement: Offline queue for pending sync
The system SHALL queue sync operations when the device is offline and replay them when connectivity returns.

#### Scenario: Writes are queued when offline
- **WHEN** a sync push fails due to network error
- **THEN** the pending changes SHALL be stored in a `syncQueue` in chrome.storage.session
- **THEN** the system SHALL NOT retry immediately

#### Scenario: Queue is flushed when online
- **WHEN** the system detects connectivity restoration (via `navigator.onLine` or successful API call)
- **THEN** the system SHALL replay queued changes in chronological order
- **THEN** successfully synced items SHALL be removed from the queue

#### Scenario: Queue has a maximum size
- **WHEN** the sync queue exceeds 5000 entries
- **THEN** the oldest entries SHALL be dropped
- **THEN** the next successful sync SHALL trigger a full reconciliation instead of incremental

### Requirement: Sync scheduling
Sync SHALL run periodically and be triggered by significant data changes.

#### Scenario: Periodic sync via chrome.alarms
- **WHEN** the extension starts
- **THEN** the system SHALL register a `memory-sync` alarm with `periodInMinutes: 30`

#### Scenario: Sync triggers on significant data accumulation
- **WHEN** more than 50 new records have been written since the last sync
- **THEN** the system SHALL trigger an immediate sync cycle
- **THEN** the threshold counter SHALL reset after sync

#### Scenario: Sync requires valid subscription
- **WHEN** a sync cycle is triggered
- **WHEN** the user's subscription tier is `free`
- **THEN** the sync SHALL be skipped
- **THEN** the system SHALL log `sync skipped: free tier` with the `memory:sync` component tag

### Requirement: Sync status reporting
The system SHALL expose sync status for display in the settings UI.

#### Scenario: Sync status includes last sync time
- **WHEN** the settings page queries sync status
- **THEN** the response SHALL include `lastSyncAt` (timestamp), `lastSyncStatus` (`success` | `failed` | `pending` | `never`), and `pendingChanges` (count)

#### Scenario: Sync errors are surfaced
- **WHEN** a sync cycle fails
- **THEN** `lastSyncStatus` SHALL be set to `failed`
- **THEN** `lastSyncError` SHALL contain the error message
- **THEN** the error SHALL be logged with the `memory:sync` component tag

### Requirement: Authentication for sync API
Sync API calls SHALL authenticate using the user's existing license token.

#### Scenario: License token is included in sync requests
- **WHEN** the system makes a sync API call
- **THEN** the request SHALL include the `Authorization: Bearer {licenseToken}` header

#### Scenario: Expired token triggers license refresh before sync
- **WHEN** a sync API call returns 401 Unauthorized
- **THEN** the system SHALL call `refreshLicense()` to obtain a new token
- **THEN** the sync request SHALL be retried with the new token
- **THEN** if the refresh also fails, sync SHALL be skipped for this cycle
