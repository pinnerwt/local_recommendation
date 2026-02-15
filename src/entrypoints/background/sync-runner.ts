import { createSyncClient, type PushPayload, type PullResponse } from '../../infra/memory/sync-client.ts';
import { syncMetadata } from '../../infra/storage/settings.ts';
import { getBackendUrl, getLicenseToken } from '../../infra/storage/state-store.ts';
import { withRetry } from '../../infra/retry.ts';
import type { createLogger } from '../../infra/logging/logger.ts';

async function pushToBackend(payload: PushPayload): Promise<{ ok: boolean }> {
  const backend = await getBackendUrl();
  const token = await getLicenseToken();
  if (!backend || !token) return { ok: false };

  const response = await withRetry(() =>
    fetch(`${backend}/api/v1/sync/push`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }),
  );

  return { ok: response.ok };
}

async function pullFromBackend(since: number): Promise<{ ok: boolean; data?: PullResponse }> {
  const backend = await getBackendUrl();
  const token = await getLicenseToken();
  if (!backend || !token) return { ok: false };

  const response = await withRetry(() =>
    fetch(`${backend}/api/v1/sync/pull?since=${since}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    }),
  );

  if (!response.ok) return { ok: false };

  const data = (await response.json()) as PullResponse;
  return { ok: true, data };
}

export async function deleteRemoteData(): Promise<{ ok: boolean }> {
  const backend = await getBackendUrl();
  const token = await getLicenseToken();
  if (!backend || !token) return { ok: false };

  const response = await withRetry(() =>
    fetch(`${backend}/api/v1/sync/data`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }),
  );

  return { ok: response.ok };
}

export async function executeSyncCycle(log: ReturnType<typeof createLogger>): Promise<void> {
  const meta = await syncMetadata.getValue();

  const client = createSyncClient({
    getBackendUrl,
    getLicenseToken,
    push: pushToBackend,
    pull: pullFromBackend,
    deleteRemote: deleteRemoteData,
  });

  try {
    const newTimestamp = await client.runSync(meta.lastSyncTimestamp);
    await syncMetadata.setValue({
      ...meta,
      lastSyncTimestamp: newTimestamp,
      lastPullTimestamp: newTimestamp,
      lastSyncStatus: 'success',
      lastSyncError: null,
      pendingChanges: 0,
    });
    log.info('sync completed', { newTimestamp });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : 'Unknown sync error';
    await syncMetadata.setValue({
      ...meta,
      lastSyncStatus: 'error',
      lastSyncError: errorMessage,
    });
    log.error('sync failed', err);
  }
}
