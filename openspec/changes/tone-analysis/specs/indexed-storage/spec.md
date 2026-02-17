## ADDED Requirements

### Requirement: Version 5 database migration for emotionPreferences
The database schema SHALL be bumped to version 5 to add the `emotionPreferences` object store. The migration SHALL be non-destructive — all existing stores and data SHALL survive the upgrade.

#### Scenario: v4 to v5 upgrade creates emotionPreferences store
- **WHEN** the extension starts with an existing v4 database
- **THEN** the `onupgradeneeded` handler SHALL create the `emotionPreferences` object store with keyPath `id`
- **THEN** the store SHALL have an index named `by-timestamp` on the `timestamp` field
- **THEN** all existing stores (signals, history, pageSummaries, temporalPatterns, feedback, embeddings, trendingContent, topicPreferences, vectorEntries) SHALL remain intact with their data preserved

#### Scenario: Fresh install creates all stores including emotionPreferences
- **WHEN** the extension is installed fresh (no existing database)
- **THEN** the database SHALL be created at version 5
- **THEN** all stores including `emotionPreferences` SHALL be created

#### Scenario: Upgrade guard prevents duplicate store creation
- **WHEN** the upgrade handler runs
- **THEN** the system SHALL check `db.objectStoreNames.contains('emotionPreferences')` before creating
- **THEN** if the store already exists, creation SHALL be skipped

### Requirement: emotionPreferences store schema
The `emotionPreferences` object store SHALL hold tone preference entries and tone profile data for the tone analysis system.

#### Scenario: Emotion preference entries are stored with required fields
- **WHEN** a tone preference entry is written to the `emotionPreferences` store
- **THEN** the record SHALL be keyed by `id`
- **THEN** the record SHALL contain: `type` (positive/negative), `emotions` (Record<string, number>), `timestamp` (number)

#### Scenario: Emotion preferences are queryable by timestamp
- **WHEN** the `emotionPreferences` store is created
- **THEN** it SHALL have an index named `by-timestamp` on the `timestamp` field

#### Scenario: Current tone profile is stored under a known key
- **WHEN** the current ToneProfile is persisted
- **THEN** it SHALL be stored in the `emotionPreferences` store under the key `'currentProfile'`
