import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import {
  type Job,
  type JobType,
  type JobStatus,
  type IJobStore,
  JobQueue,
  InMemoryJobStore,
} from './queue.ts';
import { JobScheduler, type OffscreenManager } from './scheduler.ts';

describe('Job', () => {
  it('matches design D7 schema', () => {
    const job: Job = {
      id: 'job-1',
      type: 'llm-stream',
      input: { prompt: 'hello' },
      stage: 'init',
      checkpoint: {},
      status: 'pending',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    expect(job.id).toBe('job-1');
    expect(job.type).toBe('llm-stream');
    expect(job.status).toBe('pending');
  });

  it('supports all defined job types', () => {
    const types: JobType[] = [
      'llm-stream',
      'embedding-refresh',
      'recommendation-pipeline',
      'extraction-plan-gen',
    ];
    expect(types).toHaveLength(4);
  });

  it('supports all defined statuses', () => {
    const statuses: JobStatus[] = ['pending', 'running', 'paused', 'done', 'failed'];
    expect(statuses).toHaveLength(5);
  });
});

describe('InMemoryJobStore', () => {
  let store: IJobStore;

  beforeEach(() => {
    store = new InMemoryJobStore();
  });

  it('puts and gets a job by id', async () => {
    const job: Job = {
      id: 'j1',
      type: 'llm-stream',
      input: {},
      stage: 'init',
      checkpoint: {},
      status: 'pending',
      createdAt: 1000,
      updatedAt: 1000,
    };
    await store.put(job);
    const result = await store.get('j1');
    expect(result).toEqual(job);
  });

  it('returns undefined for missing job', async () => {
    const result = await store.get('nonexistent');
    expect(result).toBeUndefined();
  });

  it('lists all jobs', async () => {
    await store.put({ id: 'a', type: 'llm-stream', input: {}, stage: '', checkpoint: {}, status: 'pending', createdAt: 1, updatedAt: 1 });
    await store.put({ id: 'b', type: 'embedding-refresh', input: {}, stage: '', checkpoint: {}, status: 'running', createdAt: 2, updatedAt: 2 });
    const all = await store.getAll();
    expect(all).toHaveLength(2);
  });

  it('lists jobs by status', async () => {
    await store.put({ id: 'a', type: 'llm-stream', input: {}, stage: '', checkpoint: {}, status: 'pending', createdAt: 1, updatedAt: 1 });
    await store.put({ id: 'b', type: 'llm-stream', input: {}, stage: '', checkpoint: {}, status: 'running', createdAt: 2, updatedAt: 2 });
    await store.put({ id: 'c', type: 'llm-stream', input: {}, stage: '', checkpoint: {}, status: 'pending', createdAt: 3, updatedAt: 3 });
    const pending = await store.getByStatus('pending');
    expect(pending).toHaveLength(2);
    expect(pending.every((j) => j.status === 'pending')).toBe(true);
  });

  it('deletes a job by id', async () => {
    await store.put({ id: 'del', type: 'llm-stream', input: {}, stage: '', checkpoint: {}, status: 'done', createdAt: 1, updatedAt: 1 });
    await store.delete('del');
    expect(await store.get('del')).toBeUndefined();
  });
});

describe('JobQueue', () => {
  let store: InMemoryJobStore;
  let queue: JobQueue;

  beforeEach(() => {
    store = new InMemoryJobStore();
    queue = new JobQueue(store);
  });

  it('creates a job with generated id and pending status', async () => {
    const job = await queue.enqueue('llm-stream', { prompt: 'test' });
    expect(job.id).toBeTruthy();
    expect(job.type).toBe('llm-stream');
    expect(job.status).toBe('pending');
    expect(job.input).toEqual({ prompt: 'test' });
    expect(job.stage).toBe('init');
    expect(job.checkpoint).toEqual({});
    expect(job.createdAt).toBeGreaterThan(0);
    expect(job.updatedAt).toBe(job.createdAt);
  });

  it('retrieves a job by id', async () => {
    const created = await queue.enqueue('embedding-refresh', {});
    const fetched = await queue.getJob(created.id);
    expect(fetched).toEqual(created);
  });

  it('returns undefined for missing job id', async () => {
    expect(await queue.getJob('nope')).toBeUndefined();
  });

  it('transitions job status from pending to running', async () => {
    const job = await queue.enqueue('llm-stream', {});
    const updated = await queue.updateStatus(job.id, 'running');
    expect(updated.status).toBe('running');
    expect(updated.updatedAt).toBeGreaterThanOrEqual(job.updatedAt);
  });

  it('transitions job status to done', async () => {
    const job = await queue.enqueue('llm-stream', {});
    await queue.updateStatus(job.id, 'running');
    const done = await queue.updateStatus(job.id, 'done');
    expect(done.status).toBe('done');
  });

  it('transitions job status to failed', async () => {
    const job = await queue.enqueue('llm-stream', {});
    await queue.updateStatus(job.id, 'running');
    const failed = await queue.updateStatus(job.id, 'failed');
    expect(failed.status).toBe('failed');
  });

  it('throws when updating nonexistent job', async () => {
    await expect(queue.updateStatus('ghost', 'running')).rejects.toThrow('not found');
  });

  it('saves and resumes from checkpoint', async () => {
    const job = await queue.enqueue('recommendation-pipeline', { candidates: 100 });
    await queue.updateStatus(job.id, 'running');

    const checkpointed = await queue.checkpoint(job.id, 'scoring', { scoredBatch: 2, lastIndex: 19 });
    expect(checkpointed.stage).toBe('scoring');
    expect(checkpointed.checkpoint).toEqual({ scoredBatch: 2, lastIndex: 19 });
    expect(checkpointed.status).toBe('running');

    await queue.updateStatus(job.id, 'paused');

    const paused = await queue.getPendingAndPaused();
    expect(paused).toHaveLength(1);
    expect(paused[0]!.id).toBe(job.id);
    expect(paused[0]!.stage).toBe('scoring');
    expect(paused[0]!.checkpoint).toEqual({ scoredBatch: 2, lastIndex: 19 });
  });

  it('lists pending and paused jobs for resumption', async () => {
    const j1 = await queue.enqueue('llm-stream', {});
    const j2 = await queue.enqueue('llm-stream', {});
    const j3 = await queue.enqueue('llm-stream', {});

    await queue.updateStatus(j2.id, 'running');
    await queue.updateStatus(j3.id, 'running');
    await queue.updateStatus(j3.id, 'done');

    const resumable = await queue.getPendingAndPaused();
    expect(resumable).toHaveLength(1);
    expect(resumable[0]!.id).toBe(j1.id);
  });

  it('cleans up completed jobs older than retention period', async () => {
    const old = await queue.enqueue('llm-stream', {});
    await queue.updateStatus(old.id, 'running');
    await queue.updateStatus(old.id, 'done');

    const stored = await store.get(old.id);
    stored!.updatedAt = Date.now() - 100_000;
    await store.put(stored!);

    const recent = await queue.enqueue('llm-stream', {});
    await queue.updateStatus(recent.id, 'running');
    await queue.updateStatus(recent.id, 'done');

    await queue.cleanup(50_000);
    expect(await queue.getJob(old.id)).toBeUndefined();
    expect(await queue.getJob(recent.id)).toBeDefined();
  });
});

describe('JobScheduler', () => {
  let alarmsStore: Map<string, { name: string; periodInMinutes?: number; delayInMinutes?: number }>;
  let alarmCallback: ((alarm: { name: string }) => void) | null;
  let offscreenManager: OffscreenManager;
  let scheduler: JobScheduler;

  beforeEach(() => {
    alarmsStore = new Map();
    alarmCallback = null;

    const mockAlarms = {
      create: mock((name: string, info: { periodInMinutes?: number; delayInMinutes?: number }) => {
        alarmsStore.set(name, { name, ...info });
      }),
      clear: mock(async (name: string) => {
        alarmsStore.delete(name);
        return true;
      }),
      getAll: mock(async () => [...alarmsStore.values()]),
      onAlarm: {
        addListener: (fn: (alarm: { name: string }) => void) => {
          alarmCallback = fn;
        },
        removeListener: () => {
          alarmCallback = null;
        },
        hasListener: () => alarmCallback !== null,
      },
    };

    (globalThis as Record<string, unknown>).chrome = {
      ...(globalThis as Record<string, unknown>).chrome as object,
      alarms: mockAlarms,
    };

    offscreenManager = {
      ensure: mock(async () => {}),
      close: mock(async () => {}),
    };

    scheduler = new JobScheduler(offscreenManager);
  });

  it('schedules a periodic alarm', async () => {
    await scheduler.schedule('embedding-refresh', { periodInMinutes: 120 });
    expect(alarmsStore.has('job:embedding-refresh')).toBe(true);
    expect(alarmsStore.get('job:embedding-refresh')?.periodInMinutes).toBe(120);
  });

  it('schedules a one-time alarm with delay', async () => {
    await scheduler.schedule('recommendation-pipeline', { delayInMinutes: 5 });
    expect(alarmsStore.has('job:recommendation-pipeline')).toBe(true);
    expect(alarmsStore.get('job:recommendation-pipeline')?.delayInMinutes).toBe(5);
  });

  it('cancels a scheduled alarm', async () => {
    await scheduler.schedule('embedding-refresh', { periodInMinutes: 120 });
    await scheduler.cancel('embedding-refresh');
    expect(alarmsStore.has('job:embedding-refresh')).toBe(false);
  });

  it('fires registered handler when alarm triggers', async () => {
    const handler = mock(async () => {});
    scheduler.on('embedding-refresh', handler);
    await scheduler.schedule('embedding-refresh', { periodInMinutes: 60 });

    alarmCallback!({ name: 'job:embedding-refresh' });
    await new Promise((r) => setTimeout(r, 10));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('ensures offscreen document before firing handler', async () => {
    const handler = mock(async () => {});
    scheduler.on('embedding-refresh', handler);
    await scheduler.schedule('embedding-refresh', { periodInMinutes: 60 });

    alarmCallback!({ name: 'job:embedding-refresh' });
    await new Promise((r) => setTimeout(r, 10));

    expect(offscreenManager.ensure).toHaveBeenCalledTimes(1);
  });

  it('ignores alarms without registered handlers', async () => {
    alarmCallback!({ name: 'job:unknown-task' });
    await new Promise((r) => setTimeout(r, 10));
    expect(offscreenManager.ensure).not.toHaveBeenCalled();
  });

  it('ignores alarms without the job: prefix', async () => {
    const handler = mock(async () => {});
    scheduler.on('embedding-refresh', handler);

    alarmCallback!({ name: 'some-other-alarm' });
    await new Promise((r) => setTimeout(r, 10));
    expect(handler).not.toHaveBeenCalled();
  });

  it('lists all scheduled jobs', async () => {
    await scheduler.schedule('embedding-refresh', { periodInMinutes: 120 });
    await scheduler.schedule('recommendation-pipeline', { delayInMinutes: 5 });
    const scheduled = await scheduler.getScheduled();
    expect(scheduled).toHaveLength(2);
    expect(scheduled.map((s) => s.name)).toContain('job:embedding-refresh');
    expect(scheduled.map((s) => s.name)).toContain('job:recommendation-pipeline');
  });
});
