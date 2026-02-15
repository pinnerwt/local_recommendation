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
