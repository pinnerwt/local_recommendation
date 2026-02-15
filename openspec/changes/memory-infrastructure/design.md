## Context

All extension data currently persists through WXT's `storage.defineItem()` API wrapping `chrome.storage.local` and `chrome.storage.session`. The storage layer (`src/infra/storage/settings.ts`) defines 24 storage items, and `state-store.ts` provides typed getter/setter wrappers consumed by the recommendation pipeline, signal collector, feedback tracker, temporal pattern detector, and UI components.

This works for settings-class data (LLM config, feature toggles, domain lists) but breaks down for high-volume behavioral data:

- **Flat arrays with no indexing** — `userSignals`, `recommendationHistory`, and `feedbackScores` are stored as JSON arrays. Every query loads the full array into memory. The recommendation pipeline's `CandidateGenerator` calls `getRecentHistory()` which deserializes the entire history array.
- **~10MB limit** — `chrome.storage.local` has a soft 10MB quota. A moderate user generating ~200 signals/day would exhaust this in months.
- **No query capabilities** — The temporal pattern detector (`TemporalPatternDetector.detect()`) takes an in-memory array of events. Return-visit detection requires scanning all signals for a domain within 24 hours.
- **No data lifecycle** — Only `llmHistory` (100 cap) and `performanceMetrics` (200 cap) have bounds. Everything else grows unbounded.
- **No cross-device continuity** — Data is trapped on a single browser instance.

The backend (FastAPI + aiosqlite) currently handles subscription/licensing only. It uses JWT auth via `backend/app/auth.py` with `user_id` claims. The existing job system (`src/infra/jobs/`) uses `chrome.alarms` for scheduling and an `OffscreenManager` for long-running work.

## Goals / Non-Goals

**Goals:**

- Replace chrome.storage with IndexedDB for high-volume data (signals, history, page summaries, temporal patterns, feedback, embeddings) while keeping chrome.storage for fast-access settings
- Provide indexed query capabilities so the recommendation pipeline, temporal detector, and signal collector can query by time range and domain without full-array scans
- Enforce data retention policies with scheduled cleanup to prevent unbounded growth
- Enable cross-device data continuity via cloud sync for premium subscribers
- Give users control over their data: export, import, deletion
- Preserve the existing `state-store.ts` API surface — callers should not need to change unless they want query capabilities

**Non-Goals:**

- General-purpose client-side database or ORM — this is purpose-built for our data access patterns
- Real-time sync or CRDT — eventual consistency with 30-minute sync intervals is sufficient
- End-to-end encryption of synced data — deferred to a future change (the backend is trusted)
- Syncing settings across devices — settings are intentionally per-device (different LLM endpoints, different domain lists)
- Full-text search of page content — page summaries are stored for reference, not searched
- Moving the job queue to IndexedDB — `InMemoryJobStore` is adequate; jobs are short-lived

## Decisions

### 1. Use `idb` library for IndexedDB access

**Choice:** Use the `idb` npm package (~1KB gzipped).

**Why:** It provides TypeScript generics for typed object stores, a promise-based API that eliminates callback nesting, and clean `onupgradeneeded` handling via a `upgrade` callback. The codebase already uses third-party wrappers where they reduce boilerplate (`@webext-core/messaging` for RPC, `wxt/utils/storage` for chrome.storage).

**Alternative considered — raw IndexedDB:** Full control, no dependency. Rejected because raw IndexedDB requires manual transaction management, event-based error handling, and verbose cursor iteration. The wrapper cost (1KB) is trivial relative to the boilerplate saved.

**Alternative considered — Dexie.js:** Feature-rich (~16KB), includes its own sync framework. Rejected as over-engineered for our needs — we don't need live queries, bulk operations beyond batch put, or Dexie's own cloud sync.

### 2. Module structure under `src/infra/memory/`

```
src/infra/memory/
├── db.ts              — Database initialization, schema definition, version upgrades
├── stores.ts          — TypeScript interfaces for each object store's record shape
├── query.ts           — Query builder wrapping IDB cursors and index ranges
├── lifecycle.ts       — Retention policies, cleanup job, quota monitoring
├── sync-client.ts     — Cloud sync client (push/pull against backend API)
├── portability.ts     — Export/import/deletion logic
├── migration.ts       — One-time chrome.storage → IndexedDB migration
├── fallback.ts        — Fallback chain (IndexedDB → memory buffer → chrome.storage)
└── *.test.ts          — Co-located tests per module
```

This follows the existing `src/infra/` pattern where each infrastructure concern gets its own directory (`jobs/`, `llm/`, `recommendation/`, `storage/`).

### 3. Adapter layer integration — not a rewrite

**Choice:** `state-store.ts` remains the public API. Functions that currently access chrome.storage for data being moved (signals, history, embeddings, feedback, trending) will delegate to the memory module instead.

```typescript
// Before:
export async function appendUserSignal(signal: UserSignal): Promise<void> {
  const signals = await userSignals.getValue();
  await userSignals.setValue([...signals, signal]);
}

// After:
export async function appendUserSignal(signal: UserSignal): Promise<void> {
  await memoryDb.put('signals', signal);
}
```

**Why:** Zero changes for callers. The recommendation pipeline's `CandidateGenDeps`, `EmbeddingDeps`, and feature modules all consume `state-store.ts` functions. Swapping the implementation underneath preserves all existing wiring.

New query capabilities (time-range, domain filtering) are exposed as new functions in `state-store.ts`, not as changes to existing signatures.

### 4. IndexedDB availability across extension contexts

All extension contexts share the same IndexedDB database:

| Context | IndexedDB Access | Usage |
|---------|-----------------|-------|
| Background service worker | Full | Writes from signal reports, migration, sync, cleanup |
| Offscreen document | Full | Embedding refresh, recommendation pipeline (long-running) |
| Content scripts | Full (same origin) | Could read directly, but will continue using RPC to background |
| Settings page | Full | Data management UI (export, import, quota display) |

Content scripts will continue using `sendMessage('reportSignal', ...)` rather than writing directly — this keeps the single-writer pattern and avoids concurrent transaction conflicts.

### 5. `updatedAt` field for sync tracking

All records in syncable stores (`history`, `feedback`, `embeddings`) will include an `updatedAt: number` field set on every write. This enables the sync protocol to query "records changed since last sync" using an index on `updatedAt`.

Non-syncable stores (`signals`, `pageSummaries`, `temporalPatterns`) do not need `updatedAt` since they are local-only.

### 6. Sync protocol: push-then-pull with timestamp cursors

**Choice:** Simple timestamp-based incremental sync. Push local changes first, then pull remote.

**Flow:**
1. Query syncable stores for records where `updatedAt > lastSyncTimestamp`
2. POST batch to `/api/v1/sync/push` with the license token
3. On success, GET `/api/v1/sync/pull?since={lastPullTimestamp}`
4. Merge pulled records using per-store conflict resolution
5. Update sync metadata in chrome.storage

**Why push-first:** Ensures the server has the latest local state before we pull, reducing the window for conflicts.

**Alternative considered — event sourcing:** Track individual write operations and replay them. Rejected as over-complex for our data patterns. Most writes are inserts (signals, feedback) or full-record updates (history, embeddings) — timestamps capture enough.

### 7. Backend sync storage

New SQLite tables in `backend/app/db.py`:

```sql
CREATE TABLE sync_history (
    url TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    data JSON NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (url, user_id),
    FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE sync_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    data JSON NOT NULL,
    dedup_key TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id),
    UNIQUE(user_id, dedup_key)
);

CREATE TABLE sync_embeddings (
    version INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    data JSON NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (version, user_id),
    FOREIGN KEY(user_id) REFERENCES users(id)
);
```

New route file: `backend/app/routes/sync.py` with three endpoints:
- `POST /api/v1/sync/push` — Receives batched records, upserts by store
- `GET /api/v1/sync/pull` — Returns records updated since the given timestamp
- `DELETE /api/v1/sync/data` — Deletes all synced data for the authenticated user

All endpoints use the existing `get_token_claims` dependency for JWT auth, extracting `user_id` from the token.

### 8. Conflict resolution strategy

| Store | Strategy | Rationale |
|-------|----------|-----------|
| `history` | Last-write-wins (by `updatedAt`) | History entries are full-record updates — later visit is the truth |
| `feedback` | Append-only, dedup by `url+timestamp+type` | Feedback is additive — keep all unique entries from all devices |
| `embeddings` | Vector averaging + sum `signalCount` | Embeddings are derived from different signal sets — averaging preserves signal from both devices |

### 9. Fallback chain for resilience

```
Primary:    IndexedDB
     ↓ (on QuotaExceededError or open failure)
Fallback:   In-memory Map<string, unknown[]> buffer (bounded at 1000 records)
     ↓ (buffer flush every 5 min via setTimeout)
Emergency:  chrome.storage.local (for signal data only, append to existing array)
```

The fallback state is tracked via a `storageMode` flag (`indexeddb` | `memory-buffer` | `chrome-storage`) logged with `memory:fallback`. On successful flush or cleanup, the system attempts to return to IndexedDB.

### 10. Alarm registration pattern

New alarms follow the existing `JobScheduler` pattern with the `job:` prefix:

| Alarm | Period | Handler |
|-------|--------|---------|
| `job:memory-cleanup` | Every 6 hours | Run retention policy cleanup |
| `job:memory-sync` | Every 30 minutes | Run sync cycle (premium only) |

Both handlers check preconditions before running (e.g., sync skips for free tier, cleanup defers if recommendation pipeline is active).

## Risks / Trade-offs

**[IndexedDB corruption] → Fallback chain + idempotent migration**
IndexedDB databases can become corrupted (rare, but documented in Chromium bugs). The fallback chain ensures the extension continues operating. If corruption is detected (open fails), the system falls back to chrome.storage and logs the issue. Users can export/import data to recover.

**[Service worker killed during migration] → Idempotent migration, source preserved until target confirmed**
Chrome can kill service workers after 30 seconds of inactivity. Migration writes to IndexedDB in batches (500 records per transaction). The source (chrome.storage) is only cleared after the entire batch succeeds and a verification count confirms the target store has the expected number of records.

**[Sync conflicts losing data] → Conservative merge strategies**
The append-only strategy for feedback ensures no user feedback is ever lost. History uses last-write-wins which could lose intermediate states, but history entries are point-in-time snapshots — only the latest matters. Embedding averaging is lossy but preserves signal from both devices.

**[Storage quota on constrained devices] → Proactive monitoring + graduated response**
Some Chromebooks and managed devices have lower IndexedDB quotas. The quota monitoring system responds at 70% (reduce retention) and 90% (emergency cleanup) to avoid hitting hard limits. The fallback chain provides a safety net.

**[`idb` dependency maintenance] → Minimal surface area**
The `idb` library is stable (last major change was v7, widely used). Our wrapper in `db.ts` isolates the dependency — if `idb` is abandoned, replacing it affects only one file.

**[Sync payload size] → Batched push with 1MB limit per request**
Large sync payloads could fail or timeout. Push requests will batch records to stay under 1MB per request. If a batch fails, it's retried independently — partial success is tracked.

## Migration Plan

**Phase 1 — IndexedDB layer with feature flag (this change):**
1. Ship the memory module with IndexedDB stores, query builder, and lifecycle management
2. Add a `local:memoryBackend` storage flag (default: `'indexeddb'`, fallback: `'chrome-storage'`)
3. Update `state-store.ts` to delegate to memory module when flag is `'indexeddb'`
4. Run migration on startup: copy chrome.storage data → IndexedDB, verify, clear source
5. If migration fails, flag stays `'chrome-storage'` and retry next startup

**Phase 2 — Cloud sync (separate deployment):**
1. Deploy backend sync routes
2. Enable sync client in extension, gated by subscription tier
3. Initial sync does a full push of local data

**Rollback:** Set `local:memoryBackend` to `'chrome-storage'`. The chrome.storage items still exist (or can be recreated from IndexedDB via export/import). No data loss in either direction.

## Open Questions

1. **Encryption at rest** — Should IndexedDB data be encrypted? Adds complexity (key management, performance overhead) but protects against local access. Deferred unless user research indicates demand.
2. **Sync payload compression** — Should push/pull payloads use gzip? Reduces bandwidth but adds complexity on both client and server. Worth investigating if sync payloads regularly exceed 500KB.
3. **Cross-browser support** — Firefox and Safari have different IndexedDB implementations and quotas. Currently out of scope (Chrome-only extension) but worth noting for future portability.
