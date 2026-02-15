import { createLogger } from '../../infra/logging/logger.ts';
import type { TaskStep } from './intent-parser.ts';

export interface ExecutorDeps {
  executeStep: (step: TaskStep) => Promise<unknown>;
  onStepUpdate: (step: TaskStep) => void;
}

const log = createLogger('feature:browser-agent');

export class TaskExecutor {
  private cancelled = false;

  constructor(private readonly deps: ExecutorDeps) {}

  async execute(
    steps: TaskStep[],
  ): Promise<{ completed: TaskStep[]; failed: TaskStep | null }> {
    this.cancelled = false;
    const completed: TaskStep[] = [];

    for (const step of steps) {
      if (this.cancelled) {
        break;
      }

      step.status = 'running';
      this.deps.onStepUpdate(this.snapshot(step));

      try {
        await this.deps.executeStep(step);
         step.status = 'done';
         this.deps.onStepUpdate(this.snapshot(step));
         completed.push(this.snapshot(step));
       } catch (e) {
         log.error('task execution failed', e);
         step.status = 'failed';
         this.deps.onStepUpdate(this.snapshot(step));
         return { completed, failed: this.snapshot(step) };
       }
    }

    return { completed, failed: null };
  }

  cancel(): void {
    this.cancelled = true;
  }

  private snapshot(step: TaskStep): TaskStep {
    return {
      ...step,
      params: { ...step.params },
    };
  }
}
