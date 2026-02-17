## ADDED Requirements

### Requirement: IndexedDB database initialization with versioned schema
The system SHALL initialize an IndexedDB database named `tiayn-memory` on extension startup. The database schema SHALL use IndexedDB's built-in versioning mechanism to support non-destructive migrations across extension updates.

#### Scenario: Database is created on first run
- **WHEN** the extension starts and no `tiayn-memory` database exists
- **THEN** the system SHALL create the database with version 1
- **THEN** the system SHALL create all object stores defined in the schema

#### Scenario: Database is upgraded on schema version bump
- **WHEN** the extension starts and the existing database version is lower than the code's schema version
- **THEN** the system SHALL run the `onupgradeneeded` handler to apply incremental migrations
- **THEN** existing data SHALL be preserved across the migration

#### Scenario: Database initialization failure is recoverable
- **WHEN** the database fails to open (corruption, quota exceeded, permission denied)
- **THEN** the system SHALL log the error with the `memory:db` component tag
- **THEN** the system SHALL fall back to chrome.storage for the current session
- **THEN** the system SHALL NOT crash or block extension startup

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

### Requirement: Query builder API for data access
The system SHALL provide a query builder API that supports filtering, ordering, and limiting results from any object store without requiring callers to work with raw IndexedDB cursors.

#### Scenario: Query by time range returns bounded results
- **WHEN** a caller queries `signals` with `{ from: timestamp1, to: timestamp2 }`
- **THEN** the system SHALL use the `by-timestamp` index to return only records within the range
- **THEN** records SHALL be ordered by timestamp ascending

#### Scenario: Query by domain returns filtered results
- **WHEN** a caller queries `signals` with `{ domain: "example.com" }`
- **THEN** the system SHALL use the `by-domain` index to return only records matching that domain

#### Scenario: Query with limit returns bounded result set
- **WHEN** a caller queries any store with `{ limit: 50 }`
- **THEN** the system SHALL return at most 50 records
- **THEN** the cursor SHALL stop advancing after the limit is reached

#### Scenario: Compound queries combine filters
- **WHEN** a caller queries `signals` with `{ domain: "example.com", from: timestamp1, to: timestamp2 }`
- **THEN** the system SHALL use the `by-domain-timestamp` compound index
- **THEN** only records matching both the domain and time range SHALL be returned

#### Scenario: Count query returns record count without loading data
- **WHEN** a caller calls `count()` on any store with optional filters
- **THEN** the system SHALL return the number of matching records
- **THEN** no record data SHALL be loaded into memory

### Requirement: Typed CRUD operations
The system SHALL expose typed create, read, update, and delete operations for each object store. Type safety SHALL be enforced at compile time via TypeScript generics.

#### Scenario: Put operation upserts a record
- **WHEN** a caller calls `put(storeName, record)` with a record whose key already exists
- **THEN** the existing record SHALL be replaced with the new record
- **WHEN** the key does not exist
- **THEN** a new record SHALL be created

#### Scenario: Get operation retrieves by primary key
- **WHEN** a caller calls `get(storeName, key)`
- **THEN** the system SHALL return the record matching the key, or `undefined` if not found

#### Scenario: Delete operation removes by primary key
- **WHEN** a caller calls `delete(storeName, key)`
- **THEN** the record SHALL be removed from the store
- **THEN** the operation SHALL succeed silently if the key does not exist

#### Scenario: Bulk put operation writes multiple records in a single transaction
- **WHEN** a caller calls `bulkPut(storeName, records)`
- **THEN** all records SHALL be written within a single IndexedDB transaction
- **THEN** if any write fails, the entire transaction SHALL be rolled back

### Requirement: Transaction management
The system SHALL support explicit read-write transactions spanning multiple stores for operations that require atomicity.

#### Scenario: Multi-store transaction commits atomically
- **WHEN** a caller opens a transaction on `['signals', 'history']` and performs writes to both
- **THEN** either all writes SHALL commit or none SHALL commit

#### Scenario: Transaction aborts on error
- **WHEN** any operation within a transaction throws an error
- **THEN** the transaction SHALL abort
- **THEN** no changes from the transaction SHALL be persisted

### Requirement: Migration from chrome.storage to IndexedDB
On extension update, the system SHALL migrate existing data from chrome.storage.local to IndexedDB for stores that are being moved. The migration SHALL run once, be idempotent, and preserve all existing data.

#### Scenario: User signals are migrated from chrome.storage
- **WHEN** the extension updates and `local:userSignals` contains data
- **WHEN** the `signals` IndexedDB store is empty
- **THEN** the system SHALL copy all signals from chrome.storage to IndexedDB
- **THEN** the system SHALL clear `local:userSignals` after successful migration

#### Scenario: Migration is idempotent
- **WHEN** the migration runs and the IndexedDB store already contains data
- **THEN** the system SHALL skip the migration for that store
- **THEN** no data SHALL be duplicated

#### Scenario: Migration failure does not lose data
- **WHEN** the migration fails midway (e.g., quota exceeded)
- **THEN** the original chrome.storage data SHALL NOT be cleared
- **THEN** the system SHALL log the error and retry on next startup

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
