import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import { ChatState, type ChatMessage, type ChatStateDeps } from './chat-state.ts';
import {
  IntentParser,
  type IntentParserDeps,
  type TaskStep,
} from './intent-parser.ts';
import { TaskExecutor, type ExecutorDeps } from './task-executor.ts';
import {
  AdapterRegistry,
  type AdapterRegistryDeps,
  type ServiceAdapter,
} from './service-adapter.ts';

describe('ChatState', () => {
  let deps: ChatStateDeps;
  let state: ChatState;
  let saveSessionMock: ReturnType<typeof mock>;

  beforeEach(() => {
    saveSessionMock = mock(async () => {});
    deps = {
      loadSession: mock(async () => []),
      saveSession: saveSessionMock,
    };
    state = new ChatState(deps);
  });

  it('adds message with generated id and timestamp', () => {
    const before = Date.now();
    const message = state.addMessage('user', 'Open docs and summarize key points');
    const after = Date.now();

    expect(typeof message.id).toBe('string');
    expect(message.id.length).toBeGreaterThan(0);
    expect(message.role).toBe('user');
    expect(message.content).toBe('Open docs and summarize key points');
    expect(message.timestamp).toBeGreaterThanOrEqual(before);
    expect(message.timestamp).toBeLessThanOrEqual(after);
  });

  it('getHistory returns all messages in order', () => {
    const first = state.addMessage('user', 'First command');
    const second = state.addMessage('assistant', 'Working on it');

    expect(state.getHistory()).toEqual([first, second]);
  });

  it('clear empties history', () => {
    state.addMessage('user', 'Clear this session');

    state.clear();

    expect(state.getHistory()).toEqual([]);
  });

  it('load restores messages from session storage', async () => {
    const loaded: ChatMessage[] = [
      {
        id: 'm1',
        role: 'user',
        content: 'Research this page',
        timestamp: 100,
      },
      {
        id: 'm2',
        role: 'assistant',
        content: 'Step plan ready',
        timestamp: 101,
      },
    ];

    deps.loadSession = mock(async () => loaded);
    state = new ChatState(deps);

    await state.load();

    expect(state.getHistory()).toEqual(loaded);
  });

  it('save persists messages to session storage', async () => {
    state.addMessage('system', 'Session initialized');
    state.addMessage('user', 'Find docs for feature flag');

    await state.save();

    expect(deps.saveSession).toHaveBeenCalledTimes(1);
    const saved = saveSessionMock.mock.calls[0]?.[0] as ChatMessage[] | undefined;
    expect(saved).toHaveLength(2);
    expect(saved?.[0]?.role).toBe('system');
    expect(saved?.[1]?.content).toBe('Find docs for feature flag');
  });
});

describe('IntentParser', () => {
  const pageContext = {
    url: 'https://example.dev/research',
    title: 'Research Page',
  };

  let deps: IntentParserDeps;
  let parser: IntentParser;
  let llmParseMock: ReturnType<typeof mock>;

  beforeEach(() => {
    const parsedSteps: TaskStep[] = [
      {
        id: 'raw-9',
        description: 'Search for references',
        action: 'search',
        params: { query: 'productivity methods' },
        status: 'done',
      },
      {
        id: 'raw-10',
        description: 'Extract main ideas',
        action: 'extract',
        params: { selector: 'article' },
        status: 'failed',
      },
    ];

    llmParseMock = mock(async () => parsedSteps);
    deps = {
      llmParse: llmParseMock,
    };
    parser = new IntentParser(deps);
  });

  it('parses command into array of TaskSteps', async () => {
    const steps = await parser.parse('Summarize and compare references', pageContext);

    expect(Array.isArray(steps)).toBe(true);
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({
      description: 'Search for references',
      action: 'search',
    });
  });

  it('each step has pending status initially', async () => {
    const steps = await parser.parse('Run an extraction flow', pageContext);

    expect(steps.every((step) => step.status === 'pending')).toBe(true);
  });

  it('includes page context in LLM call', async () => {
    await parser.parse('Inspect this page and gather links', pageContext);

    expect(deps.llmParse).toHaveBeenCalledTimes(1);
    expect(deps.llmParse).toHaveBeenCalledWith(
      'Inspect this page and gather links',
      pageContext,
    );
  });

  it('returns empty array for unparseable command', async () => {
    deps.llmParse = mock(async () => []);
    parser = new IntentParser(deps);

    const steps = await parser.parse('???', pageContext);

    expect(steps).toEqual([]);
  });

  it('steps have sequential IDs', async () => {
    const steps = await parser.parse('Plan and execute', pageContext);

    expect(steps.map((step) => step.id)).toEqual(['step-1', 'step-2']);
  });
});

describe('TaskExecutor', () => {
  function createSteps(): TaskStep[] {
    return [
      {
        id: 'step-1',
        description: 'Search docs',
        action: 'search',
        params: { query: 'browser automation patterns' },
        status: 'pending',
      },
      {
        id: 'step-2',
        description: 'Navigate to top result',
        action: 'navigate',
        params: { url: 'https://docs.dev/top' },
        status: 'pending',
      },
      {
        id: 'step-3',
        description: 'Extract key points',
        action: 'extract',
        params: { selector: 'main' },
        status: 'pending',
      },
    ];
  }

  it('executes all steps sequentially', async () => {
    const order: string[] = [];
    const deps: ExecutorDeps = {
      executeStep: mock(async (step: TaskStep) => {
        order.push(step.id);
      }),
      onStepUpdate: mock((_step: TaskStep) => {}),
    };

    const executor = new TaskExecutor(deps);
    const steps = createSteps();
    const result = await executor.execute(steps);

    expect(order).toEqual(['step-1', 'step-2', 'step-3']);
    expect(result.completed.map((step) => step.id)).toEqual([
      'step-1',
      'step-2',
      'step-3',
    ]);
    expect(result.failed).toBeNull();
  });

  it("updates step status to 'running' then 'done'", async () => {
    const deps: ExecutorDeps = {
      executeStep: mock(async () => {}),
      onStepUpdate: mock((_step: TaskStep) => {}),
    };
    const executor = new TaskExecutor(deps);
    const steps = createSteps();

    await executor.execute(steps);

    expect(steps.map((step) => step.status)).toEqual(['done', 'done', 'done']);
  });

  it('failed step halts execution', async () => {
    const deps: ExecutorDeps = {
      executeStep: mock(async (step: TaskStep) => {
        if (step.id === 'step-2') {
          throw new Error('navigation failed');
        }
      }),
      onStepUpdate: mock((_step: TaskStep) => {}),
    };
    const executor = new TaskExecutor(deps);
    const steps = createSteps();

    const result = await executor.execute(steps);

    expect(deps.executeStep).toHaveBeenCalledTimes(2);
    expect(result.completed.map((step) => step.id)).toEqual(['step-1']);
    expect(result.failed?.id).toBe('step-2');
  });

  it("failed step status is 'failed'", async () => {
    const deps: ExecutorDeps = {
      executeStep: mock(async (step: TaskStep) => {
        if (step.id === 'step-2') {
          throw new Error('network error');
        }
      }),
      onStepUpdate: mock((_step: TaskStep) => {}),
    };
    const executor = new TaskExecutor(deps);
    const steps = createSteps();

    const result = await executor.execute(steps);

    expect(result.failed?.status).toBe('failed');
    expect(steps[1]?.status).toBe('failed');
  });

  it("remaining steps after failure stay 'pending'", async () => {
    const deps: ExecutorDeps = {
      executeStep: mock(async (step: TaskStep) => {
        if (step.id === 'step-2') {
          throw new Error('extract failed');
        }
      }),
      onStepUpdate: mock((_step: TaskStep) => {}),
    };
    const executor = new TaskExecutor(deps);
    const steps = createSteps();

    await executor.execute(steps);

    expect(steps[2]?.status).toBe('pending');
  });

  it('cancel stops execution at current step', async () => {
    const deps: ExecutorDeps = {
      executeStep: mock(async () => {}),
      onStepUpdate: mock((_step: TaskStep) => {}),
    };
    const executor = new TaskExecutor(deps);
    deps.executeStep = mock(async (step: TaskStep) => {
      if (step.id === 'step-1') {
        executor.cancel();
      }
    });

    const steps = createSteps();
    const result = await executor.execute(steps);

    expect(deps.executeStep).toHaveBeenCalledTimes(1);
    expect(result.completed.map((step) => step.id)).toEqual(['step-1']);
    expect(steps[1]?.status).toBe('pending');
  });

  it('calls onStepUpdate for each status change', async () => {
    const onStepUpdate = mock((_step: TaskStep) => {});
    const deps: ExecutorDeps = {
      executeStep: mock(async (step: TaskStep) => {
        if (step.id === 'step-2') {
          throw new Error('blocked');
        }
      }),
      onStepUpdate,
    };
    const executor = new TaskExecutor(deps);
    const steps = createSteps();

    await executor.execute(steps);

    expect(onStepUpdate).toHaveBeenCalledTimes(4);
    const statuses = onStepUpdate.mock.calls.map(
      (call: [TaskStep]) => call[0].status,
    );
    expect(statuses).toEqual(['running', 'done', 'running', 'failed']);
  });
});

describe('AdapterRegistry', () => {
  let deps: AdapterRegistryDeps;
  let registry: AdapterRegistry;

  const searchAdapter: ServiceAdapter = {
    id: 'web-search',
    name: 'Web Search',
    requiredConfig: ['apiKey', 'endpoint'],
    execute: async (_action: string, _params: Record<string, unknown>) => ({ ok: true }),
  };

  const extractAdapter: ServiceAdapter = {
    id: 'extractor',
    name: 'Extractor',
    requiredConfig: [],
    execute: async (_action: string, _params: Record<string, unknown>) => ({ ok: true }),
  };

  beforeEach(() => {
    deps = {
      getConfig: mock(async () => undefined),
    };
    registry = new AdapterRegistry(deps);
  });

  it('registers and retrieves adapter by id', () => {
    registry.register(searchAdapter);

    expect(registry.get('web-search')).toBe(searchAdapter);
  });

  it('lists all registered adapters', () => {
    registry.register(searchAdapter);
    registry.register(extractAdapter);

    const listed = registry.list();

    expect(listed).toHaveLength(2);
    expect(listed.map((adapter) => adapter.id)).toEqual([
      'web-search',
      'extractor',
    ]);
  });

  it('isConfigured returns true when config has all required keys', async () => {
    deps.getConfig = mock(async () => ({
      apiKey: 'secret',
      endpoint: 'https://api.service.dev',
    }));
    registry = new AdapterRegistry(deps);
    registry.register(searchAdapter);

    expect(await registry.isConfigured('web-search')).toBe(true);
  });

  it('isConfigured returns false when config is missing', async () => {
    deps.getConfig = mock(async () => ({ apiKey: 'only-key' }));
    registry = new AdapterRegistry(deps);
    registry.register(searchAdapter);

    expect(await registry.isConfigured('web-search')).toBe(false);
  });

  it('get returns undefined for unregistered adapter', () => {
    expect(registry.get('not-registered')).toBeUndefined();
  });
});
