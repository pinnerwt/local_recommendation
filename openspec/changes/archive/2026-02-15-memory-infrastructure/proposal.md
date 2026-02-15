## Why

All extension data currently lives in `chrome.storage.local` (flat arrays, ~10MB limit) and `chrome.storage.session` (ephemeral). As user signals, browsing history, page summaries, and recommendation data accumulate, this approach hits hard walls: no indexed queries, unbounded array growth (most stores lack caps), no cross-device continuity, and no user data portability. The user-profiling spec already calls for IndexedDB storage (line 36) but the implementation stores embeddings in chrome.storage instead. Building a proper persistence layer now prevents data loss, unlocks efficient queries for the recommendation pipeline, and enables the cloud sync users expect from a productivity tool.

## What Changes

- Introduce an IndexedDB persistence layer (`src/infra/memory/`) with typed object stores for signals, browsing history, page summaries, temporal patterns, feedback, and user embeddings
- Add a query engine supporting time-range, domain, and topic-based lookups — replacing the current pattern of loading entire arrays into memory
- Implement data lifecycle management: configurable retention policies per store, periodic cleanup via `chrome.alarms`, and storage quota monitoring with graceful degradation
- Build a cloud sync module that incrementally syncs user data to the backend, with conflict resolution and offline-first semantics
- Add data export/import for user portability and GDPR-style data control (download my data, delete my data)
- Migrate existing `chrome.storage.local` data (userSignals, recommendationHistory, userEmbedding, feedbackScores, trendingContent) into IndexedDB on extension update, keeping chrome.storage for small/fast-access settings (LLM config, toggles, domain lists)

## Capabilities

### New Capabilities
- `indexed-storage`: IndexedDB wrapper with typed object stores, secondary indices, cursor-based iteration, and a query builder API for the extension's data access patterns
- `data-lifecycle`: Retention policies per data type (e.g., signals: 90 days, page summaries: 30 days), scheduled cleanup jobs, storage quota monitoring, and graceful degradation when nearing limits
- `cloud-sync`: Incremental sync protocol between IndexedDB and backend API, conflict resolution (last-write-wins with vector clocks for embeddings), offline queue, and sync status reporting
- `data-portability`: Full data export (JSON), selective import, bulk deletion, and a settings UI section for data management

### Modified Capabilities
- `user-profiling`: Storage backend changes from chrome.storage arrays to IndexedDB stores — fulfilling the existing spec requirement for IndexedDB (spec line 36). Signal queries gain time-range and domain filtering. Embedding storage gains versioning and refresh timestamps.

## Impact

- **Storage layer** (`src/infra/storage/`): `state-store.ts` functions for signals, history, embeddings, feedback, and trending content will delegate to the new IndexedDB layer instead of chrome.storage. Settings-only functions (LLM config, toggles, domains) remain unchanged.
- **Recommendation pipeline** (`src/infra/recommendation/`): `candidate-gen.ts` queries IndexedDB for history instead of loading full arrays. `signal-collector.ts` writes to IndexedDB. `user-embedding.ts` reads/writes versioned embeddings from IndexedDB. `feedback-tracker.ts` uses timestamped IndexedDB records enabling proper 30-day decay.
- **Background service worker** (`src/entrypoints/background/`): New alarm handlers for data cleanup and sync jobs. Handlers updated to use IndexedDB-backed APIs.
- **Offscreen document** (`src/entrypoints/offscreen/`): Long-running jobs (embedding refresh, recommendation pipeline) operate on IndexedDB directly for better performance.
- **Settings page** (`src/entrypoints/settings/`): New "Data Management" section for export, import, sync status, and storage usage display.
- **Backend** (`backend/`): New sync API endpoints for incremental data push/pull, data export download, and bulk deletion.
- **Dependencies**: New dependency on `idb` (typed IndexedDB wrapper, ~1KB gzipped) or raw IndexedDB with a thin typed wrapper.
- **Migration**: One-time migration on extension update moves existing chrome.storage data into IndexedDB. Backward-compatible — old data format is read and transformed.
