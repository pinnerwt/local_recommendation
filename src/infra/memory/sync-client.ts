import { getAll, get, put, bulkPut } from './db.ts';
import { query } from './query.ts';
import type { HistoryRecord, FeedbackRecord, EmbeddingRecord } from './stores.ts';
import {
  syncQueue,
  appendToSyncQueue,
  clearSyncQueue,
  type SyncQueueEntry,
} from '../storage/settings.ts';

export interface PushPayload {
  history?: HistoryRecord[];
  feedback?: FeedbackRecord[];
  embeddings?: EmbeddingRecord[];
}

export interface PullResponse {
  history: HistoryRecord[];
  feedback: FeedbackRecord[];
  embeddings: EmbeddingRecord[];
}

export interface SyncClientDeps {
  getBackendUrl: () => Promise<string>;
  getLicenseToken: () => Promise<string>;
  push: (payload: PushPayload) => Promise<{ ok: boolean }>;
  pull: (since: number) => Promise<{ ok: boolean; data?: PullResponse }>;
  deleteRemote: () => Promise<{ ok: boolean }>;
}

export type SyncState = 'idle' | 'syncing' | 'error';

interface SyncStatus {
  state: SyncState;
  lastSyncAt: number | null;
  lastError: string | null;
  pendingChanges: number;
}

export interface SyncClient {
  runSync: (lastSyncTimestamp: number) => Promise<number>;
  getSyncStatus: () => SyncStatus;
  deleteRemoteData: () => Promise<boolean>;
}

const PAYLOAD_SIZE_LIMIT = 1024 * 1024;

export function createSyncClient(deps: SyncClientDeps): SyncClient {
  let state: SyncState = 'idle';
  let lastSyncAt: number | null = null;
  let lastError: string | null = null;
  let pendingChanges = 0;

  async function pushWithBatching(payload: PushPayload, queued: SyncQueueEntry[]): Promise<void> {
    const serialized = JSON.stringify(payload);
    if (serialized.length <= PAYLOAD_SIZE_LIMIT) {
      await deps.push(payload);
      if (queued.length > 0) await clearSyncQueue();
      return;
    }

    const storeKeys = (['history', 'feedback', 'embeddings'] as const).filter(k => payload[k]?.length);
    for (const key of storeKeys) {
      const batch: PushPayload = { [key]: payload[key] };
      await deps.push(batch);
    }
    if (queued.length > 0) await clearSyncQueue();
  }

  async function runSync(lastSyncTimestamp: number): Promise<number> {
    state = 'syncing';
    lastError = null;

    try {
      const queued = await syncQueue.getValue();

      const changedHistory = await query('history')
        .byIndex('by-updatedAt')
        .above(lastSyncTimestamp, false)
        .execute();

      const changedFeedback = await query('feedback')
        .byIndex('by-updatedAt')
        .above(lastSyncTimestamp, false)
        .execute();

      const changedEmbeddings = await query('embeddings')
        .byIndex('by-updatedAt')
        .above(lastSyncTimestamp, false)
        .execute();

      const payload: PushPayload = {};
      if (changedHistory.length > 0) payload.history = changedHistory;
      if (changedFeedback.length > 0) payload.feedback = changedFeedback;
      if (changedEmbeddings.length > 0) payload.embeddings = changedEmbeddings;

      if (queued.length > 0) {
        for (const entry of queued) {
          if (entry.storeName === 'history') {
            if (!payload.history) payload.history = [];
            payload.history.push(entry.record as HistoryRecord);
          } else if (entry.storeName === 'feedback') {
            if (!payload.feedback) payload.feedback = [];
            payload.feedback.push(entry.record as FeedbackRecord);
          } else if (entry.storeName === 'embeddings') {
            if (!payload.embeddings) payload.embeddings = [];
            payload.embeddings.push(entry.record as EmbeddingRecord);
          }
        }
      }

      if (payload.history || payload.feedback || payload.embeddings) {
        try {
          await pushWithBatching(payload, queued);
        } catch (pushErr) {
          const entries: SyncQueueEntry[] = [];
          if (payload.history) {
            for (const r of payload.history) entries.push({ storeName: 'history', record: r, queuedAt: Date.now() });
          }
          if (payload.feedback) {
            for (const r of payload.feedback) entries.push({ storeName: 'feedback', record: r, queuedAt: Date.now() });
          }
          if (payload.embeddings) {
            for (const r of payload.embeddings) entries.push({ storeName: 'embeddings', record: r, queuedAt: Date.now() });
          }
          await appendToSyncQueue(entries);
          throw pushErr;
        }
      }

      if (queued.length > 0 && !(payload.history || payload.feedback || payload.embeddings)) {
        await clearSyncQueue();
      }

      const pullResult = await deps.pull(lastSyncTimestamp);
      if (pullResult.ok && pullResult.data) {
        await mergePulledData(pullResult.data);
      }

      const now = Date.now();
      lastSyncAt = now;
      pendingChanges = 0;
      state = 'idle';
      return now;
    } catch (err: unknown) {
      state = 'error';
      lastError = err instanceof Error ? err.message : 'Unknown sync error';
      throw err;
    }
  }

  function getSyncStatus(): SyncStatus {
    return {
      state,
      lastSyncAt,
      lastError,
      pendingChanges,
    };
  }

  async function deleteRemoteData(): Promise<boolean> {
    const result = await deps.deleteRemote();
    return result.ok;
  }

  return { runSync, getSyncStatus, deleteRemoteData };
}

async function mergePulledData(data: PullResponse): Promise<void> {
  if (data.history.length > 0) {
    for (const record of data.history) {
      const existing = await query('history')
        .byIndex('by-domain')
        .equals(record.domain)
        .execute();
      const match = existing.find((h) => h.url === record.url);
      if (!match || record.updatedAt > match.updatedAt) {
        await put('history', record);
      }
    }
  }

  if (data.feedback.length > 0) {
    for (const record of data.feedback) {
      const matches = await query('feedback')
        .byIndex('by-timestamp')
        .equals(record.timestamp)
        .execute();
      const isDuplicate = matches.some(
        (m) => m.url === record.url && m.type === record.type,
      );
      if (!isDuplicate) {
        await put('feedback', record);
      }
    }
  }

  if (data.embeddings.length > 0) {
    for (const record of data.embeddings) {
      const existing = record.version ? await get('embeddings', record.version) : undefined;
      if (existing) {
        const mergedVector: Record<string, number> = { ...existing.vector };
        for (const [topic, weight] of Object.entries(record.vector)) {
          mergedVector[topic] = ((mergedVector[topic] ?? 0) + weight) / 2;
        }
        await put('embeddings', {
          ...record,
          vector: mergedVector,
          signalCount: (existing.signalCount ?? 0) + (record.signalCount ?? 0),
        });
      } else {
        await put('embeddings', record);
      }
    }
  }
}
