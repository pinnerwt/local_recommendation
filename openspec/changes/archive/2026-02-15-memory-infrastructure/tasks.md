## 1. Setup & Module Structure

- [x] 1.1 Install `idb` npm dependency
- [x] 1.2 Create `src/infra/memory/` directory structure (db.ts, stores.ts, query.ts, lifecycle.ts, sync-client.ts, portability.ts, migration.ts, fallback.ts)
- [x] 1.3 Define TypeScript interfaces for all object store record types in `stores.ts` (SignalRecord, HistoryRecord, PageSummaryRecord, TemporalPatternRecord, FeedbackRecord, EmbeddingRecord) with `updatedAt` on syncable stores
- [x] 1.4 Define the `MemoryDB` typed schema interface for `idb` (maps store names to record types, key paths, and index definitions)

## 2. IndexedDB Core

- [x] 2.1 Write tests for database initialization: first-run creation, schema upgrade, and open-failure fallback (`db.test.ts`)
- [x] 2.2 Implement `db.ts`: `openDatabase()` function using `idb.openDB()` with versioned `upgrade` callback that creates all 6 object stores and their indices
- [x] 2.3 Write tests for typed CRUD operations: put (insert + upsert), get by key, delete by key, bulkPut with rollback on failure
- [x] 2.4 Implement typed CRUD operations in `db.ts`: `put()`, `get()`, `del()`, `bulkPut()` with proper transaction handling
- [x] 2.5 Write tests for multi-store transaction: atomic commit and abort-on-error
- [x] 2.6 Implement `transaction()` helper in `db.ts` that opens a read-write transaction spanning specified stores

## 3. Query Builder

- [x] 3.1 Write tests for query builder: time-range query, domain filter, compound domain+time query, limit, count (`query.test.ts`)
- [x] 3.2 Implement `query.ts`: `QueryBuilder` class with `.from(store)`, `.where(index, range)`, `.limit(n)`, `.execute()`, `.count()` methods that use IDBKeyRange and cursor iteration

## 4. Fallback Chain

- [x] 4.1 Write tests for fallback behavior: IndexedDB failure triggers memory buffer, buffer flush retries, buffer bounded at 1000 records, mode tracking (`fallback.test.ts`)
- [x] 4.2 Implement `fallback.ts`: `FallbackStorage` class wrapping `MemoryDB` with in-memory buffer, flush timer, and `storageMode` flag

## 5. Migration

- [x] 5.1 Add `local:memoryBackend` storage item to `settings.ts` (default: `'indexeddb'`, fallback: `'chrome-storage'`)
- [x] 5.2 Write tests for migration: signals migration, history migration, embeddings migration, idempotency (skip if target non-empty), failure preserves source (`migration.test.ts`)
- [x] 5.3 Implement `migration.ts`: `migrateFromChromeStorage()` that batch-copies (500/tx) userSignals, recommendationHistory, userEmbedding, feedbackScores, trendingContent from chrome.storage to IndexedDB, verifies counts, then clears source

## 6. State Store Integration

- [x] 6.1 Add new query-capable functions to `state-store.ts`: `querySignalsByTimeRange(from, to)`, `querySignalsByDomain(domain, from?, to?)`, `queryHistoryByDomain(domain)`, `queryRecentHistory(days)`, `getLatestEmbedding()`, `queryFeedbackByTimeRange(from, to)`
- [x] 6.2 Write tests for updated state-store functions that now delegate to IndexedDB (`state-store.test.ts` additions)
- [x] 6.3 Update existing state-store functions to delegate to memory module: `appendUserSignal`, `getUserSignals`, `getRecentHistory`, `setRecentHistory`, `getUserEmbedding`, `setUserEmbedding`, `getTrendingContent`, `setTrendingContent`, `getFeedbackScores`, `setFeedbackScores`
- [x] 6.4 Remove migrated chrome.storage items from `settings.ts` (userSignals, recommendationHistory, userEmbedding, trendingContent, feedbackScores) — they become IndexedDB-only after migration

## 7. Data Lifecycle

- [x] 7.1 Write tests for retention policy enforcement: signals 90d, pageSummaries 30d, feedback 60d, temporalPatterns 30d, history 180d, embeddings keep-5 (`lifecycle.test.ts`)
- [x] 7.2 Write tests for quota monitoring: check after cleanup, warning at 70%, emergency at 90%
- [x] 7.3 Implement `lifecycle.ts`: `RetentionPolicy` config, `runCleanup()` that iterates stores and deletes expired records in 500-record batches, `checkQuota()` using `navigator.storage.estimate()`
- [x] 7.4 Implement emergency cleanup: delete oldest 25% from largest store when >90% utilization
- [x] 7.5 Register `job:memory-cleanup` alarm (periodInMinutes: 360) in background service worker startup, wire to `runCleanup()` handler with recommendation-pipeline-active guard

## 8. Recommendation Pipeline Integration

- [x] 8.1 Update `signal-collector.ts` to use the IndexedDB-backed `appendUserSignal()` (no changes needed if it already calls state-store)
- [x] 8.2 Update `user-embedding.ts` `EmbeddingDeps` to use `getLatestEmbedding()` and versioned `setUserEmbedding()` that writes to embeddings store with version metadata
- [x] 8.3 Update `feedback-tracker.ts` to persist entries to IndexedDB via `state-store.ts` and implement `getTopicScores()` with per-entry decay calculation querying by time range
- [x] 8.4 Update `temporal-patterns.ts` to read signals from IndexedDB via `querySignalsByTimeRange()` and write detected patterns to `temporalPatterns` store with `detectedAt` timestamp
- [x] 8.5 Update `candidate-gen.ts` `CandidateGenDeps.getRecentHistory` to use `queryRecentHistory(7)` (IndexedDB-backed, returns only last 7 days)
- [x] 8.6 Update existing recommendation pipeline tests to work with IndexedDB-backed mocks and verify no regressions

## 9. Backend Sync API

- [x] 9.1 Add sync tables to `backend/app/db.py`: `sync_history` (PK: url+user_id), `sync_feedback` (PK: auto, unique user_id+dedup_key), `sync_embeddings` (PK: version+user_id)
- [x] 9.2 Write tests for `POST /api/v1/sync/push`: upsert history, append-dedup feedback, upsert embeddings, auth required (`tests/test_sync.py`)
- [x] 9.3 Write tests for `GET /api/v1/sync/pull?since=`: returns records updated after timestamp, scoped to user_id
- [x] 9.4 Write tests for `DELETE /api/v1/sync/data`: deletes all synced data for authenticated user
- [x] 9.5 Implement `backend/app/routes/sync.py` with push, pull, and delete endpoints using `get_token_claims` for auth
- [x] 9.6 Register sync router in `backend/app/main.py`

## 10. Cloud Sync Client

- [x] 10.1 Add sync storage items to `settings.ts`: `local:syncMetadata` (lastSyncTimestamp, lastPullTimestamp, lastSyncStatus, lastSyncError, pendingChanges) and `session:syncQueue`
- [x] 10.2 Write tests for sync client: push changed records, pull and merge, conflict resolution (LWW for history, append for feedback, vector-average for embeddings), offline queue, subscription gate (`sync-client.test.ts`)
- [x] 10.3 Implement `sync-client.ts`: `SyncClient` class with `runSync()` (push-then-pull), `resolveConflict()` per store strategy, `queueForSync()` offline buffer, and `getSyncStatus()` for UI
- [x] 10.4 Add sync-related messages to `ProtocolMap` in `contracts.ts`: `getSyncStatus()`, `triggerSync()`, `getSyncMetadata()`
- [x] 10.5 Add sync RPC handlers in background `handlers.ts`
- [x] 10.6 Register `job:memory-sync` alarm (periodInMinutes: 30) in background startup, wire handler with subscription-tier guard and 50-record accumulation trigger

## 11. Data Portability

- [x] 11.1 Write tests for full export: all stores included, `_meta` header with counts/version, file naming (`portability.test.ts`)
- [x] 11.2 Write tests for selective import: store selection, merge strategies (history upsert, feedback dedup, embedding merge), file validation, rejection of invalid format
- [x] 11.3 Write tests for bulk deletion: local-only clears IndexedDB + synced chrome.storage but keeps settings, cloud deletion calls DELETE endpoint and resets sync metadata
- [x] 11.4 Implement `portability.ts`: `exportAllData()` returning JSON blob with `_meta`, `importData(file, selectedStores)` with per-store merge logic, `deleteAllData(includeCloud)` clearing stores and optionally calling backend
- [x] 11.5 Add portability messages to `ProtocolMap`: `exportData()`, `importData(data)`, `deleteAllData(data: { includeCloud: boolean })`, `getStorageStats()`
- [x] 11.6 Add portability RPC handlers in background `handlers.ts`

## 12. Settings UI — Data Management

- [x] 12.1 Add "Data Management" section component to settings page with storage usage display (total MB, per-store record counts, quota percentage, last cleanup time)
- [x] 12.2 Add "Export My Data" button that calls `sendMessage('exportData')` and triggers browser download of the JSON file
- [x] 12.3 Add "Import Data" file picker with store selection checkboxes, progress indicator, and summary display on completion
- [x] 12.4 Add "Delete All Local Data" button with double-confirmation dialog (type "DELETE" to confirm) and optional "Also delete from cloud" checkbox
- [x] 12.5 Add sync status display (last sync time, status, pending count, "Sync Now" button) visible only for non-free subscription tiers; show upgrade prompt for free users

## 13. Background Wiring & Integration

- [x] 13.1 Update background `index.ts` startup to call `openDatabase()`, run `migrateFromChromeStorage()`, and register cleanup/sync alarms
- [x] 13.2 Wire `reportSignal` handler to write to IndexedDB via updated `appendUserSignal()`
- [x] 13.3 Run full test suite (`bun test`) — fix any integration issues from the storage backend swap
- [x] 13.4 Run build (`wxt build`) and verify zero type errors and successful compilation
- [x] 13.5 Run backend tests (`pytest`) — verify sync route tests pass
