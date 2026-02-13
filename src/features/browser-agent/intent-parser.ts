export type TaskAction =
  | 'search'
  | 'navigate'
  | 'extract'
  | 'synthesize'
  | 'integrate';

export interface TaskStep {
  id: string;
  description: string;
  action: TaskAction;
  params: Record<string, unknown>;
  status: 'pending' | 'running' | 'done' | 'failed';
}

export interface IntentParserDeps {
  llmParse: (
    command: string,
    pageContext: { url: string; title: string },
  ) => Promise<TaskStep[]>;
}

const VALID_ACTIONS: ReadonlyArray<TaskAction> = [
  'search',
  'navigate',
  'extract',
  'synthesize',
  'integrate',
];

export class IntentParser {
  constructor(private readonly deps: IntentParserDeps) {}

  async parse(
    command: string,
    pageContext: { url: string; title: string },
  ): Promise<TaskStep[]> {
    const parsed = await this.deps.llmParse(command, pageContext);

    if (parsed.length === 0) {
      return [];
    }

    const normalized: TaskStep[] = [];

    for (const [index, step] of parsed.entries()) {
      if (!this.isValidAction(step.action)) {
        continue;
      }

      normalized.push({
        id: `step-${index + 1}`,
        description: step.description,
        action: step.action,
        params: step.params,
        status: 'pending',
      });
    }

    return normalized;
  }

  private isValidAction(action: string): action is TaskAction {
    return VALID_ACTIONS.includes(action as TaskAction);
  }
}
