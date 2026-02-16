## ADDED Requirements

### Requirement: Full data export in JSON format
The system SHALL allow the user to export all their stored data as a single JSON file for portability and transparency. The export SHALL include the `vectorEntries` store instead of the deprecated `topicPreferences` store.

#### Scenario: Export includes all user data stores
- **WHEN** the user clicks "Export My Data" in the settings page
- **THEN** the system SHALL read all records from: `signals`, `history`, `pageSummaries`, `temporalPatterns`, `feedback`, `embeddings`, `trendingContent`, `vectorEntries`
- **THEN** the system SHALL also include chrome.storage items: domain lists, feature toggles, feedback scores
- **THEN** the data SHALL be serialized as a JSON file with a top-level key per store
- **THEN** the file SHALL be named `tiayn-export-{YYYY-MM-DD}.json`

#### Scenario: Export includes metadata header
- **WHEN** the export file is generated
- **THEN** it SHALL include a `_meta` key with: `exportedAt` (ISO timestamp), `extensionVersion`, `schemaVersion` (4), `recordCounts` (per store including `vectorEntries`)

#### Scenario: Export streams large datasets
- **WHEN** the total data exceeds 10MB
- **THEN** the system SHALL use streaming serialization to avoid holding the full dataset in memory
- **THEN** the export SHALL complete without causing the service worker to be killed

#### Scenario: Export is triggered via settings page
- **WHEN** the user navigates to Settings → Data Management
- **THEN** an "Export My Data" button SHALL be visible
- **THEN** clicking the button SHALL initiate the export and trigger a browser download

### Requirement: Selective data import
The system SHALL allow the user to import data from a previously exported JSON file, with control over which stores to import. The import SHALL handle both old format (`topicPreferences`) and new format (`vectorEntries`).

#### Scenario: Import presents store selection
- **WHEN** the user selects a JSON file via the "Import Data" button
- **THEN** the system SHALL parse the `_meta.recordCounts` to show available stores and their record counts
- **THEN** the user SHALL be able to select which stores to import via checkboxes
- **THEN** `vectorEntries` SHALL appear in the store list when present

#### Scenario: Import merges with existing data
- **WHEN** the user confirms import for selected stores
- **THEN** for `history`: records SHALL be upserted by URL key (imported record wins if `lastVisit` is newer)
- **THEN** for `signals` and `feedback`: records SHALL be appended (deduped by timestamp + url + type)
- **THEN** for `embeddings`: the latest version from the import SHALL be merged with the current embedding
- **THEN** for `vectorEntries`: records SHALL be upserted by id (imported record replaces existing)

#### Scenario: Import handles legacy topicPreferences format
- **WHEN** the imported file contains `topicPreferences` but no `vectorEntries`
- **THEN** the system SHALL transform each `TopicPreferenceRecord` to a `VectorEntry` format
- **THEN** the transformed records SHALL be imported into the `vectorEntries` store
- **THEN** no data SHALL be lost during format transformation

#### Scenario: Import validates file format
- **WHEN** the imported file is missing the `_meta` key or has an incompatible `schemaVersion`
- **THEN** the system SHALL display an error message: "Invalid or incompatible export file"
- **THEN** no data SHALL be imported

#### Scenario: Import shows progress and summary
- **WHEN** import is in progress
- **THEN** the UI SHALL show a progress indicator with records processed per store
- **WHEN** import completes
- **THEN** the UI SHALL show a summary: records imported, records skipped (duplicates), records failed

### Requirement: Bulk data deletion
The system SHALL allow the user to delete all their stored data from the extension and optionally from the cloud.

#### Scenario: Local deletion clears all IndexedDB stores
- **WHEN** the user clicks "Delete All Local Data" and confirms the destructive action
- **THEN** the system SHALL clear all records from all IndexedDB object stores
- **THEN** the system SHALL clear synced data from chrome.storage.local (signals, history, embeddings, feedback, trending)
- **THEN** the system SHALL NOT delete settings (LLM config, toggles, domain lists)
- **THEN** a success message SHALL be displayed

#### Scenario: Cloud deletion requests server-side removal
- **WHEN** the user checks "Also delete from cloud" before confirming deletion
- **THEN** the system SHALL call `DELETE /api/v1/sync/data` with the license token
- **THEN** the server SHALL delete all synced data for that user
- **THEN** `lastSyncTimestamp` and `lastPullTimestamp` SHALL be reset

#### Scenario: Deletion requires double confirmation
- **WHEN** the user clicks "Delete All Local Data"
- **THEN** a confirmation dialog SHALL appear with the text: "This will permanently delete all your browsing data, signals, and embeddings. This cannot be undone."
- **THEN** the user SHALL type "DELETE" to confirm
- **THEN** only after typing "DELETE" SHALL the delete button become enabled

### Requirement: Data management section in settings page
The settings page SHALL include a "Data Management" section providing access to export, import, and deletion controls, plus storage usage statistics.

#### Scenario: Storage usage is displayed
- **WHEN** the user opens Settings → Data Management
- **THEN** the section SHALL display: total IndexedDB usage (MB), per-store record counts, quota utilization percentage, last cleanup timestamp

#### Scenario: Sync status is displayed for subscribed users
- **WHEN** the user's subscription tier is not `free`
- **THEN** the Data Management section SHALL display: last sync time, sync status, pending changes count
- **THEN** a "Sync Now" button SHALL be available to trigger immediate sync

#### Scenario: Sync controls are hidden for free users
- **WHEN** the user's subscription tier is `free`
- **THEN** the sync status and "Sync Now" button SHALL NOT be displayed
- **THEN** an upgrade prompt SHALL be shown instead
