import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import '../../test-utils/setup.ts';
import { closeDatabase, resetDatabaseInstance, put, getAll, count } from './db.ts';
import { resetFallback } from './fallback.ts';
import {
  createSyncClient,
  type SyncClientDeps,
  type PushPayload,
  type PullResponse,
} from './sync-client.ts';

function makeDeps(overrides?: Partial<SyncClientDeps>): SyncClientDeps {
  return {
    getBackendUrl: async () => 'https://api.test.com',
    getLicenseToken: async () => 'test-token',
    push: async () => ({ ok: true }),
    pull: async () => ({ ok: true, data: { history: [], feedback: [], embeddings: [] } }),
    deleteRemote: async () => ({ ok: true }),
    ...overrides,
  };
}

beforeEach(() => {
  closeDatabase();
  resetDatabaseInstance();
  resetFallback();
  globalThis.indexedDB = new IDBFactory();
});

describe('runSync push', () => {
  it('pushes changed history records', async () => {
    const now = Date.now();
    await put('history', {
      url: 'https://a.com',
      title: 'A',
      domain: 'a.com',
      topics: ['tech'],
      dwellMs: 5000,
      scrollDepth: 80,
      visitCount: 1,
      lastVisit: now,
      updatedAt: now,
    });

    let pushed: PushPayload | undefined;
    const client = createSyncClient(
      makeDeps({
        push: async (payload: PushPayload) => {
          pushed = payload;
          return { ok: true };
        },
      }),
    );

    await client.runSync(0);

    expect(pushed).toBeDefined();
    expect(pushed!.history).toHaveLength(1);
    expect(pushed!.history![0]!.url).toBe('https://a.com');
  });

  it('pushes changed feedback records', async () => {
    const now = Date.now();
    await put('feedback', {
      type: 'positive',
      topics: ['tech'],
      url: 'https://a.com',
      timestamp: now,
      updatedAt: now,
    });

    let pushed: PushPayload | undefined;
    const client = createSyncClient(
      makeDeps({
        push: async (payload: PushPayload) => {
          pushed = payload;
          return { ok: true };
        },
      }),
    );

    await client.runSync(0);

    expect(pushed).toBeDefined();
    expect(pushed!.feedback!.length).toBeGreaterThan(0);
  });

  it('pushes changed embedding records', async () => {
    const now = Date.now();
    await put('embeddings', {
      version: 1,
      vector: { tech: 0.8 },
      createdAt: now,
      signalCount: 10,
      updatedAt: now,
    });

    let pushed: PushPayload | undefined;
    const client = createSyncClient(
      makeDeps({
        push: async (payload: PushPayload) => {
          pushed = payload;
          return { ok: true };
        },
      }),
    );

    await client.runSync(0);

    expect(pushed).toBeDefined();
    expect(pushed!.embeddings).toHaveLength(1);
  });
});

describe('runSync pull', () => {
  it('merges pulled history records', async () => {
    const now = Date.now();
    const client = createSyncClient(
      makeDeps({
        pull: async () => ({
          ok: true,
          data: {
            history: [
              {
                url: 'https://pulled.com',
                title: 'Pulled',
                domain: 'pulled.com',
                topics: ['news'],
                dwellMs: 3000,
                scrollDepth: 60,
                visitCount: 2,
                lastVisit: now,
                updatedAt: now,
              },
            ],
            feedback: [],
            embeddings: [],
          },
        }),
      }),
    );

    await client.runSync(0);

    const history = await getAll('history');
    expect(history).toHaveLength(1);
    expect(history[0]!.url).toBe('https://pulled.com');
  });

  it('merges pulled feedback records', async () => {
    const now = Date.now();
    const client = createSyncClient(
      makeDeps({
        pull: async () => ({
          ok: true,
          data: {
            history: [],
            feedback: [
              {
                type: 'positive' as const,
                topics: ['tech'],
                url: 'https://a.com',
                timestamp: now,
                updatedAt: now,
              },
            ],
            embeddings: [],
          },
        }),
      }),
    );

    await client.runSync(0);

    expect(await count('feedback')).toBe(1);
  });
});

describe('getSyncStatus', () => {
  it('returns idle status initially', () => {
    const client = createSyncClient(makeDeps());
    const status = client.getSyncStatus();
    expect(status.state).toBe('idle');
  });
});
