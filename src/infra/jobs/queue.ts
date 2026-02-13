export type JobType = 'llm-stream' | 'embedding-refresh' | 'recommendation-pipeline' | 'extraction-plan-gen';
export type JobStatus = 'pending' | 'running' | 'paused' | 'done' | 'failed';

export interface Job {
  id: string;
  type: JobType;
  input: Record<string, unknown>;
  stage: string;
  checkpoint: Record<string, unknown>;
  status: JobStatus;
  createdAt: number;
  updatedAt: number;
}

export interface IJobStore {
  get(id: string): Promise<Job | undefined>;
  getAll(): Promise<Job[]>;
  getByStatus(status: JobStatus): Promise<Job[]>;
  put(job: Job): Promise<void>;
  delete(id: string): Promise<void>;
}

export class InMemoryJobStore implements IJobStore {
  private jobs = new Map<string, Job>();

  async get(id: string): Promise<Job | undefined> {
    const job = this.jobs.get(id);
    return job ? { ...job } : undefined;
  }

  async getAll(): Promise<Job[]> {
    return [...this.jobs.values()].map((j) => ({ ...j }));
  }

  async getByStatus(status: JobStatus): Promise<Job[]> {
    return [...this.jobs.values()].filter((j) => j.status === status).map((j) => ({ ...j }));
  }

  async put(job: Job): Promise<void> {
    this.jobs.set(job.id, { ...job });
  }

  async delete(id: string): Promise<void> {
    this.jobs.delete(id);
  }
}

export class JobQueue {
  constructor(private store: IJobStore) {}

  async enqueue(type: JobType, input: Record<string, unknown>): Promise<Job> {
    const now = Date.now();
    const job: Job = {
      id: crypto.randomUUID(),
      type,
      input,
      stage: 'init',
      checkpoint: {},
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    await this.store.put(job);
    return job;
  }

  async getJob(id: string): Promise<Job | undefined> {
    return this.store.get(id);
  }

  async updateStatus(id: string, status: JobStatus): Promise<Job> {
    const job = await this.store.get(id);
    if (!job) throw new Error(`Job ${id} not found`);
    job.status = status;
    job.updatedAt = Date.now();
    await this.store.put(job);
    return job;
  }

  async checkpoint(id: string, stage: string, checkpoint: Record<string, unknown>): Promise<Job> {
    const job = await this.store.get(id);
    if (!job) throw new Error(`Job ${id} not found`);
    job.stage = stage;
    job.checkpoint = checkpoint;
    job.updatedAt = Date.now();
    await this.store.put(job);
    return job;
  }

  async getPendingAndPaused(): Promise<Job[]> {
    const [pending, paused] = await Promise.all([
      this.store.getByStatus('pending'),
      this.store.getByStatus('paused'),
    ]);
    return [...pending, ...paused];
  }

  async cleanup(retentionMs: number): Promise<void> {
    const now = Date.now();
    const all = await this.store.getAll();
    const terminal: JobStatus[] = ['done', 'failed'];
    for (const job of all) {
      if (terminal.includes(job.status) && now - job.updatedAt > retentionMs) {
        await this.store.delete(job.id);
      }
    }
  }
}
