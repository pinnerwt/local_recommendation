## ADDED Requirements

### Requirement: Version 4 database migration for vectorEntries
The database schema SHALL be bumped to version 4 to add the `vectorEntries` object store. The migration SHALL be non-destructive — all existing stores and data SHALL survive the upgrade.

#### Scenario: v3 to v4 upgrade creates vectorEntries store
- **WHEN** the extension starts with an existing v3 database
- **THEN** the `onupgradeneeded` handler SHALL create the `vectorEntries` object store with keyPath `id`
- **THEN** the store SHALL have an index named `by-lastSeen` on `metadata.lastSeen`
- **THEN** all existing stores (signals, history, pageSummaries, temporalPatterns, feedback, embeddings, trendingContent, topicPreferences) SHALL remain intact with their data preserved

#### Scenario: Fresh install creates all stores including vectorEntries
- **WHEN** the extension is installed fresh (no existing database)
- **THEN** the database SHALL be created at version 4
- **THEN** all stores including `vectorEntries` SHALL be created

#### Scenario: Upgrade guard prevents duplicate store creation
- **WHEN** the upgrade handler runs
- **THEN** the system SHALL check `db.objectStoreNames.contains('vectorEntries')` before creating
- **THEN** if the store already exists, creation SHALL be skipped

### Requirement: VectorEntry CRUD accessor functions
The state store SHALL expose typed accessor functions for the `vectorEntries` object store, following the same patterns as existing accessor functions.

#### Scenario: Get all vector entries
- **WHEN** `getAllVectorEntries()` is called
- **THEN** the system SHALL return all records from the `vectorEntries` store as an array

#### Scenario: Put vector entry record
- **WHEN** `putVectorEntry(record)` is called
- **THEN** the record SHALL be upserted into the `vectorEntries` store by `id`

#### Scenario: Delete vector entry by ID
- **WHEN** `deleteVectorEntry(id)` is called
- **THEN** the record SHALL be removed from the store
- **THEN** the operation SHALL succeed silently if the ID does not exist

#### Scenario: Clear all vector entries
- **WHEN** `clearVectorEntries()` is called
- **THEN** all records SHALL be removed from the `vectorEntries` store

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
- `topicPreferences` — topic preference entries with signed weights, dense embedding vectors, and model identifiers, keyed by topic name (unique) **(deprecated — retained for backward compatibility)**
- `vectorEntries` — unified vector store entries with UUID keys, 384-dim dense embeddings, and metadata (label, weight, domain, lastSeen, modelId)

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

#### Scenario: Vector entry records are stored with required fields
- **WHEN** a vector entry is written to the `vectorEntries` store
- **THEN** the record SHALL be keyed by `id` (UUID string)
- **THEN** the record SHALL contain: `id` (string), `embedding` (384-dim number array), `metadata` object with `label` (string), `weight` (signed number), `domain` (string), `lastSeen` (timestamp), `modelId` (string)
