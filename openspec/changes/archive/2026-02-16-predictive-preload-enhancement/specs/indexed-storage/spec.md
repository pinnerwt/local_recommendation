## MODIFIED Requirements

### Requirement: Typed object stores for extension data
The database SHALL contain the following object stores, each with a typed schema enforced at the API layer:

- `signals` — browsing signals (dwell, scroll, click, bounce, return-visit) with auto-incrementing key
- `history` — browsing history entries keyed by URL
- `pageSummaries` — extracted page content/summaries keyed by URL
- `temporalPatterns` — detected time-based browsing patterns with auto-incrementing key
- `feedback` — recommendation feedback entries with auto-incrementing key
- `embeddings` — versioned user topic embeddings keyed by version ID
- `trendingContent` — trending content entries keyed by URL
- `topicPreferences` — topic preference entries with signed weights, dense embedding vectors, and model identifiers, keyed by topic name (unique)

#### Scenario: Signal records are stored with required fields
- **WHEN** a signal is written to the `signals` store
- **THEN** the record SHALL contain: `type`, `url`, `domain`, `value`, `timestamp`
- **THEN** the record SHALL receive an auto-incremented key

#### Scenario: History entries are keyed by URL
- **WHEN** a history entry is written to the `history` store
- **THEN** the record SHALL be keyed by `url`
- **THEN** the record SHALL contain: `url`, `title`, `domain`, `topics`, `dwellMs`, `scrollDepth`, `visitCount`, `lastVisit`

#### Scenario: Embedding records include version metadata
- **WHEN** an embedding is written to the `embeddings` store
- **THEN** the record SHALL contain: `version` (auto-incrementing key), `vector` (TopicVector), `createdAt` (timestamp), `signalCount` (number of signals used to build it)

#### Scenario: Topic preference records are stored with required fields
- **WHEN** a topic preference is written to the `topicPreferences` store
- **THEN** the record SHALL be keyed by `topic` (unique)
- **THEN** the record SHALL contain: `topic` (string), `weight` (signed number), `embedding` (384-dim number array), `modelId` (string), `updatedAt` (timestamp)

### Requirement: Secondary indices for efficient querying
Each object store SHALL define secondary indices to support the extension's query patterns without full-store scans.

#### Scenario: Signals are queryable by timestamp
- **WHEN** the `signals` store is created
- **THEN** it SHALL have an index named `by-timestamp` on the `timestamp` field

#### Scenario: Signals are queryable by domain
- **WHEN** the `signals` store is created
- **THEN** it SHALL have an index named `by-domain` on the `domain` field

#### Scenario: Signals are queryable by domain and timestamp together
- **WHEN** the `signals` store is created
- **THEN** it SHALL have a compound index named `by-domain-timestamp` on `[domain, timestamp]`

#### Scenario: History entries are queryable by last visit time
- **WHEN** the `history` store is created
- **THEN** it SHALL have an index named `by-lastVisit` on the `lastVisit` field

#### Scenario: History entries are queryable by domain
- **WHEN** the `history` store is created
- **THEN** it SHALL have an index named `by-domain` on the `domain` field

#### Scenario: Feedback entries are queryable by timestamp
- **WHEN** the `feedback` store is created
- **THEN** it SHALL have an index named `by-timestamp` on the `timestamp` field

#### Scenario: Temporal patterns are queryable by time slot
- **WHEN** the `temporalPatterns` store is created
- **THEN** it SHALL have an index named `by-timeSlot` on the `timeSlot` field

#### Scenario: Topic preferences are queryable by topic name
- **WHEN** the `topicPreferences` store is created
- **THEN** it SHALL have a unique index on the `topic` field as the primary key

## ADDED Requirements

### Requirement: Version 3 database migration for topic preferences
The database schema SHALL be bumped to version 3 to add the `topicPreferences` object store. The migration SHALL be non-destructive — all existing stores and data SHALL survive the upgrade.

#### Scenario: v2 to v3 upgrade creates topicPreferences store
- **WHEN** the extension starts with an existing v2 database
- **THEN** the `onupgradeneeded` handler SHALL create the `topicPreferences` object store
- **THEN** all existing stores (signals, history, pageSummaries, temporalPatterns, feedback, embeddings, trendingContent) SHALL remain intact with their data preserved

#### Scenario: Fresh install creates all stores including topicPreferences
- **WHEN** the extension is installed fresh (no existing database)
- **THEN** the database SHALL be created at version 3
- **THEN** all stores including `topicPreferences` SHALL be created

#### Scenario: Upgrade guard prevents duplicate store creation
- **WHEN** the upgrade handler runs
- **THEN** the system SHALL check `db.objectStoreNames.contains('topicPreferences')` before creating
- **THEN** if the store already exists, creation SHALL be skipped

### Requirement: Topic preference CRUD accessor functions
The state store SHALL expose typed accessor functions for the `topicPreferences` object store, following the same patterns as existing accessor functions.

#### Scenario: Get all topic preferences
- **WHEN** `getAllTopicPreferences()` is called
- **THEN** the system SHALL return all records from the `topicPreferences` store as an array

#### Scenario: Get single topic preference by topic name
- **WHEN** `getTopicPreference("AI model")` is called
- **THEN** the system SHALL return the matching record, or `undefined` if not found

#### Scenario: Put topic preference record
- **WHEN** `putTopicPreference(record)` is called
- **THEN** the record SHALL be upserted into the `topicPreferences` store

#### Scenario: Delete topic preference by topic name
- **WHEN** `deleteTopicPreference("AI model")` is called
- **THEN** the record SHALL be removed from the store
- **THEN** the operation SHALL succeed silently if the topic does not exist

#### Scenario: Clear all topic preferences
- **WHEN** `clearTopicPreferences()` is called
- **THEN** all records SHALL be removed from the `topicPreferences` store
