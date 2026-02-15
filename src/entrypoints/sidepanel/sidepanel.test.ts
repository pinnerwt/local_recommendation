import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  createChatController,
  formatTimestamp,
  getMessageStyle,
  getStatusBadgeStyle,
  getDomainStripView,
  setupTabListeners,
  QUICK_ACTIONS,
  INITIAL_DOMAIN_STATE,
  loadDomainState,
  type ChatController,
  type UIMessage,
  type DomainState,
  type DomainStateDeps,
  type TabListenerDeps,
} from './chat-controller.ts';

describe('formatTimestamp', () => {
  it('returns HH:MM format', () => {
    const ts = new Date(2024, 0, 15, 14, 30).getTime();
    const result = formatTimestamp(ts);
    expect(result).toMatch(/^\d{1,2}:\d{2}$/);
  });
});

describe('getMessageStyle', () => {
  it('user messages have blue background and right alignment', () => {
    const style = getMessageStyle('user');
    expect(style.backgroundColor).toBe('#3b82f6');
    expect(style.color).toBe('#fff');
    expect(style.alignSelf).toBe('flex-end');
    expect(style.borderRadius).toBe('12px 12px 0 12px');
  });

  it('assistant messages have grey background and left alignment', () => {
    const style = getMessageStyle('assistant');
    expect(style.backgroundColor).toBe('#f3f4f6');
    expect(style.color).toBe('#1f2937');
    expect(style.alignSelf).toBe('flex-start');
    expect(style.borderRadius).toBe('12px 12px 12px 0');
  });

  it('system messages are centered and italic', () => {
    const style = getMessageStyle('system');
    expect(style.textAlign).toBe('center');
    expect(style.fontStyle).toBe('italic');
    expect(style.alignSelf).toBe('center');
  });
});

describe('getStatusBadgeStyle', () => {
  it('pending has grey background', () => {
    expect(getStatusBadgeStyle('pending').backgroundColor).toBe('#9ca3af');
  });

  it('running has blue background', () => {
    expect(getStatusBadgeStyle('running').backgroundColor).toBe('#3b82f6');
  });

  it('done has green background', () => {
    expect(getStatusBadgeStyle('done').backgroundColor).toBe('#22c55e');
  });

  it('failed has red background', () => {
    expect(getStatusBadgeStyle('failed').backgroundColor).toBe('#ef4444');
  });
});

describe('QUICK_ACTIONS', () => {
  it('has exactly 4 default actions', () => {
    expect(QUICK_ACTIONS).toHaveLength(4);
  });

  it('each action has label and prompt', () => {
    for (const action of QUICK_ACTIONS) {
      expect(typeof action.label).toBe('string');
      expect(action.label.length).toBeGreaterThan(0);
      expect(typeof action.prompt).toBe('string');
      expect(action.prompt.length).toBeGreaterThan(0);
    }
  });

  it('includes summarize, extract, links, translate', () => {
    const labels = QUICK_ACTIONS.map((a) => a.label);
    expect(labels).toContain('Summarize this page');
    expect(labels).toContain('Extract key points');
    expect(labels).toContain('Find all links');
    expect(labels).toContain('Translate this page');
  });
});

describe('loadDomainState', () => {
  function createDeps(overrides: Partial<DomainStateDeps> = {}): DomainStateDeps {
    return {
      queryActiveTab: mock(async () => [{ url: 'https://example.com/page' }]),
      isDomainWhitelisted: mock(async () => false),
      isDomainMuted: mock(async () => false),
      ...overrides,
    };
  }

  it('returns domain name from active tab', async () => {
    const state = await loadDomainState(createDeps());
    expect(state.domain).toBe('example.com');
    expect(state.reason).toBeNull();
    expect(state.loading).toBe(false);
  });

  it('returns whitelisted true when domain is whitelisted', async () => {
    const deps = createDeps({ isDomainWhitelisted: mock(async () => true) });
    const state = await loadDomainState(deps);
    expect(state.whitelisted).toBe(true);
  });

  it('returns muted true when domain is muted', async () => {
    const deps = createDeps({ isDomainMuted: mock(async () => true) });
    const state = await loadDomainState(deps);
    expect(state.muted).toBe(true);
  });

  it('returns null domain for non-http tabs', async () => {
    const deps = createDeps({
      queryActiveTab: mock(async () => [{ url: 'chrome://settings' }]),
    });
    const state = await loadDomainState(deps);
    expect(state.domain).toBeNull();
    expect(state.reason).toBe('unsupported-page');
  });

  it('returns null domain when no active tab', async () => {
    const deps = createDeps({
      queryActiveTab: mock(async () => []),
    });
    const state = await loadDomainState(deps);
    expect(state.domain).toBeNull();
    expect(state.reason).toBe('no-tab');
  });

  it('returns null domain when tab has no URL', async () => {
    const deps = createDeps({
      queryActiveTab: mock(async () => [{}]),
    });
    const state = await loadDomainState(deps);
    expect(state.domain).toBeNull();
    expect(state.reason).toBe('no-tab');
  });

  it('initial state has loading true', () => {
    expect(INITIAL_DOMAIN_STATE.loading).toBe(true);
    expect(INITIAL_DOMAIN_STATE.domain).toBeNull();
    expect(INITIAL_DOMAIN_STATE.whitelisted).toBe(false);
    expect(INITIAL_DOMAIN_STATE.muted).toBe(false);
    expect(INITIAL_DOMAIN_STATE.reason).toBeNull();
  });

  it('returns reason null on successful resolution', async () => {
    const state = await loadDomainState(createDeps());
    expect(state.reason).toBeNull();
    expect(state.domain).toBe('example.com');
  });

  it('returns reason unsupported-page for non-http protocol', async () => {
    const deps = createDeps({
      queryActiveTab: mock(async () => [{ url: 'chrome://settings' }]),
    });
    const state = await loadDomainState(deps);
    expect(state.reason).toBe('unsupported-page');
    expect(state.domain).toBeNull();
  });

  it('returns reason unsupported-page for file protocol', async () => {
    const deps = createDeps({
      queryActiveTab: mock(async () => [{ url: 'file:///tmp/test.html' }]),
    });
    const state = await loadDomainState(deps);
    expect(state.reason).toBe('unsupported-page');
    expect(state.domain).toBeNull();
  });

  it('returns reason no-tab when tab array is empty', async () => {
    const deps = createDeps({
      queryActiveTab: mock(async () => []),
    });
    const state = await loadDomainState(deps);
    expect(state.reason).toBe('no-tab');
    expect(state.domain).toBeNull();
  });

  it('returns reason no-tab when tab has no URL', async () => {
    const deps = createDeps({
      queryActiveTab: mock(async () => [{}]),
    });
    const state = await loadDomainState(deps);
    expect(state.reason).toBe('no-tab');
    expect(state.domain).toBeNull();
  });

  it('returns reason error when isDomainWhitelisted rejects', async () => {
    const deps = createDeps({
      isDomainWhitelisted: mock(async () => { throw new Error('msg failed'); }),
    });
    const state = await loadDomainState(deps);
    expect(state.reason).toBe('error');
    expect(state.domain).toBeNull();
  });

  it('returns reason error when isDomainMuted rejects', async () => {
    const deps = createDeps({
      isDomainMuted: mock(async () => { throw new Error('msg failed'); }),
    });
    const state = await loadDomainState(deps);
    expect(state.reason).toBe('error');
    expect(state.domain).toBeNull();
  });
});

describe('getDomainStripView', () => {
  it('returns loading when state is loading', () => {
    const state: DomainState = { domain: null, reason: null, whitelisted: false, muted: false, loading: true };
    expect(getDomainStripView(state)).toEqual({ kind: 'loading' });
  });

  it('returns resolved with domain data when domain is present', () => {
    const state: DomainState = { domain: 'example.com', reason: null, whitelisted: true, muted: false, loading: false };
    expect(getDomainStripView(state)).toEqual({ kind: 'resolved', domain: 'example.com', whitelisted: true, muted: false });
  });

  it('returns unsupported when reason is unsupported-page', () => {
    const state: DomainState = { domain: null, reason: 'unsupported-page', whitelisted: false, muted: false, loading: false };
    expect(getDomainStripView(state)).toEqual({ kind: 'unsupported' });
  });

  it('returns no-tab when reason is no-tab', () => {
    const state: DomainState = { domain: null, reason: 'no-tab', whitelisted: false, muted: false, loading: false };
    expect(getDomainStripView(state)).toEqual({ kind: 'no-tab' });
  });

  it('returns error when reason is error', () => {
    const state: DomainState = { domain: null, reason: 'error', whitelisted: false, muted: false, loading: false };
    expect(getDomainStripView(state)).toEqual({ kind: 'error' });
  });

  it('returns no-tab as fallback when reason is null and domain is null', () => {
    const state: DomainState = { domain: null, reason: null, whitelisted: false, muted: false, loading: false };
    expect(getDomainStripView(state)).toEqual({ kind: 'no-tab' });
  });
});

describe('setupTabListeners', () => {
  function createMockEvent() {
    const handlers: Array<(...args: unknown[]) => void> = [];
    return {
      addListener: (fn: (...args: unknown[]) => void) => { handlers.push(fn); },
      removeListener: (fn: (...args: unknown[]) => void) => {
        const idx = handlers.indexOf(fn);
        if (idx >= 0) handlers.splice(idx, 1);
      },
      _fire: (...args: unknown[]) => handlers.forEach((h) => h(...args)),
    };
  }

  it('calls refresh when tab is activated', () => {
    const onActivated = createMockEvent();
    const onUpdated = createMockEvent();
    const refresh = mock(() => {});
    const cleanup = setupTabListeners({ onActivated, onUpdated, refresh });
    onActivated._fire({ tabId: 1 });
    expect(refresh).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('calls refresh when tab URL changes', () => {
    const onActivated = createMockEvent();
    const onUpdated = createMockEvent();
    const refresh = mock(() => {});
    const cleanup = setupTabListeners({ onActivated, onUpdated, refresh });
    onUpdated._fire(1, { url: 'https://new.com' }, {});
    expect(refresh).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('does not call refresh when tab updates without URL change', () => {
    const onActivated = createMockEvent();
    const onUpdated = createMockEvent();
    const refresh = mock(() => {});
    const cleanup = setupTabListeners({ onActivated, onUpdated, refresh });
    onUpdated._fire(1, { status: 'loading' }, {});
    expect(refresh).not.toHaveBeenCalled();
    cleanup();
  });

  it('removes listeners on cleanup', () => {
    const onActivated = createMockEvent();
    const onUpdated = createMockEvent();
    const refresh = mock(() => {});
    const cleanup = setupTabListeners({ onActivated, onUpdated, refresh });
    cleanup();
    onActivated._fire({ tabId: 2 });
    onUpdated._fire(2, { url: 'https://other.com' }, {});
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('plan generation button logic', () => {
  it('button should be disabled when domain is null', async () => {
    const deps = {
      queryActiveTab: mock(async () => []),
      isDomainWhitelisted: mock(async () => false),
      isDomainMuted: mock(async () => false),
    };
    const state = await loadDomainState(deps);
    const disabled = !state.domain;
    expect(disabled).toBe(true);
  });

  it('button should be disabled on unsupported page', async () => {
    const deps = {
      queryActiveTab: mock(async () => [{ url: 'chrome://settings' }]),
      isDomainWhitelisted: mock(async () => false),
      isDomainMuted: mock(async () => false),
    };
    const state = await loadDomainState(deps);
    const disabled = !state.domain || state.reason === 'unsupported-page';
    expect(disabled).toBe(true);
    expect(state.reason).toBe('unsupported-page');
  });

  it('button should be enabled on valid HTTP page', async () => {
    const deps = {
      queryActiveTab: mock(async () => [{ url: 'https://example.com/page' }]),
      isDomainWhitelisted: mock(async () => true),
      isDomainMuted: mock(async () => false),
    };
    const state = await loadDomainState(deps);
    const disabled = !state.domain || state.reason === 'unsupported-page';
    expect(disabled).toBe(false);
    expect(state.domain).toBe('example.com');
  });
});

describe('extraction plan block apply logic', () => {
  it('merging parsed block fields with existing plan produces correct result', () => {
    const currentPlan = {
      version: 1,
      domain: 'example.com',
      selectors: { title: 'h1' },
      transforms: [],
      contentSelector: 'article',
      stripSelectors: ['.nav'],
      primaryLinkSelector: '.old-selector',
    };
    const blockParsed = { primaryLinkSelector: '.new-selector > a' };

    const merged = { ...currentPlan, ...blockParsed };

    expect(merged.primaryLinkSelector).toBe('.new-selector > a');
    expect(merged.domain).toBe('example.com');
    expect(merged.selectors).toEqual({ title: 'h1' });
  });

  it('merging with null current plan uses block fields only', () => {
    const currentPlan = null;
    const blockParsed = { primaryLinkSelector: '.result > a', version: 1, domain: 'test.com' };

    const merged = { ...(currentPlan ?? {}), ...blockParsed };

    expect(merged.primaryLinkSelector).toBe('.result > a');
    expect(merged.domain).toBe('test.com');
  });

  it('block with parsed null indicates invalid JSON and should trigger error', () => {
    const { parseExtractionPlanBlocks } = require('./plan-block-parser.ts') as typeof import('./plan-block-parser.ts');
    const blocks = parseExtractionPlanBlocks('```extraction-plan\n{invalid json}\n```');

    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.parsed).toBeNull();
  });

  it('block with valid JSON has non-null parsed', () => {
    const { parseExtractionPlanBlocks } = require('./plan-block-parser.ts') as typeof import('./plan-block-parser.ts');
    const blocks = parseExtractionPlanBlocks('```extraction-plan\n{"primaryLinkSelector": ".result > a"}\n```');

    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.parsed).toEqual({ primaryLinkSelector: '.result > a' });
  });
});

describe('ChatController', () => {
  let controller: ChatController;
  let saveSessionMock: ReturnType<typeof mock>;
  let loadSessionMock: ReturnType<typeof mock>;
  let onStateChange: ReturnType<typeof mock>;
  let mockStream: {
    send: ReturnType<typeof mock>;
    onChunk: ReturnType<typeof mock>;
    onDone: ReturnType<typeof mock>;
    onError: ReturnType<typeof mock>;
    disconnect: ReturnType<typeof mock>;
  };

  beforeEach(() => {
    saveSessionMock = mock(async () => {});
    loadSessionMock = mock(async () => []);

    mockStream = {
      send: mock(() => {}),
      onChunk: mock(() => {}),
      onDone: mock(() => {}),
      onError: mock(() => {}),
      disconnect: mock(() => {}),
    };

    onStateChange = mock(() => {});

    controller = createChatController({
      loadSession: loadSessionMock,
      saveSession: saveSessionMock,
      createStream: () => mockStream,
      onStateChange,
    });
  });

  it('starts with empty messages', () => {
    const state = controller.getState();
    expect(state.messages).toEqual([]);
    expect(state.isStreaming).toBe(false);
    expect(state.taskSteps).toEqual([]);
  });

  it('sendMessage adds user message to list', () => {
    controller.sendMessage('Hello agent');
    const state = controller.getState();
    const userMsgs = state.messages.filter((m: UIMessage) => m.role === 'user');
    expect(userMsgs).toHaveLength(1);
    expect(userMsgs[0]!.content).toBe('Hello agent');
  });

  it('sendMessage trims whitespace', () => {
    controller.sendMessage('  hello  ');
    const state = controller.getState();
    expect(state.messages[0]!.content).toBe('hello');
  });

  it('sendMessage rejects empty string', () => {
    controller.sendMessage('');
    expect(controller.getState().messages).toHaveLength(0);
  });

  it('sendMessage rejects whitespace-only string', () => {
    controller.sendMessage('   ');
    expect(controller.getState().messages).toHaveLength(0);
  });

  it('sendMessage triggers state change', () => {
    controller.sendMessage('test');
    expect(onStateChange).toHaveBeenCalled();
  });

  it('sendMessage creates stream and sends history', () => {
    controller.sendMessage('find docs');
    expect(mockStream.send).toHaveBeenCalledTimes(1);

    const sentData = mockStream.send.mock.calls[0]![0] as Record<string, unknown>;
    expect(sentData.featureId).toBe('browser-agent');
    expect(Array.isArray(sentData.messages)).toBe(true);
  });

  it('sendMessage adds empty assistant message for streaming', () => {
    controller.sendMessage('go');
    const state = controller.getState();
    const assistantMsgs = state.messages.filter(
      (m: UIMessage) => m.role === 'assistant',
    );
    expect(assistantMsgs).toHaveLength(1);
    expect(assistantMsgs[0]!.content).toBe('');
    expect(state.isStreaming).toBe(true);
  });

  it('onChunk appends text to assistant message', () => {
    controller.sendMessage('start');

    const chunkHandler = mockStream.onChunk.mock.calls[0]![0] as (
      chunk: string,
    ) => void;
    chunkHandler('Hello');
    chunkHandler(' world');

    const state = controller.getState();
    const assistantMsg = state.messages.find(
      (m: UIMessage) => m.role === 'assistant',
    );
    expect(assistantMsg?.content).toBe('Hello world');
  });

  it('onDone finalizes streaming and saves session', () => {
    controller.sendMessage('run');

    const doneHandler = mockStream.onDone.mock.calls[0]![0] as () => void;
    doneHandler();

    expect(controller.getState().isStreaming).toBe(false);
    expect(saveSessionMock).toHaveBeenCalled();
  });

  it('onError shows error in assistant message', () => {
    controller.sendMessage('fail');

    const errorHandler = mockStream.onError.mock.calls[0]![0] as (
      err: string,
    ) => void;
    errorHandler('Connection failed');

    const state = controller.getState();
    const assistantMsg = state.messages.find(
      (m: UIMessage) => m.role === 'assistant',
    );
    expect(assistantMsg?.content).toContain('Connection failed');
    expect(state.isStreaming).toBe(false);
  });

  it('load restores messages from session', async () => {
    loadSessionMock.mockImplementation(async () => [
      { id: 'm1', role: 'user', content: 'old message', timestamp: 100 },
      {
        id: 'm2',
        role: 'assistant',
        content: 'old reply',
        timestamp: 101,
      },
    ]);

    await controller.load();

    const state = controller.getState();
    expect(state.messages).toHaveLength(2);
    expect(state.messages[0]!.content).toBe('old message');
    expect(state.messages[1]!.content).toBe('old reply');
  });

  it('task steps can be set and retrieved', () => {
    controller.setTaskSteps([
      {
        id: 'step-1',
        description: 'Search docs',
        action: 'search',
        params: {},
        status: 'pending',
      },
      {
        id: 'step-2',
        description: 'Extract data',
        action: 'extract',
        params: {},
        status: 'pending',
      },
    ]);

    expect(controller.getState().taskSteps).toHaveLength(2);
    expect(controller.getState().taskSteps[0]!.status).toBe('pending');
  });

  it('updateStepStatus changes individual step status', () => {
    controller.setTaskSteps([
      {
        id: 'step-1',
        description: 'Navigate',
        action: 'navigate',
        params: {},
        status: 'pending',
      },
    ]);

    controller.updateStepStatus('step-1', 'running');
    expect(controller.getState().taskSteps[0]!.status).toBe('running');

    controller.updateStepStatus('step-1', 'done');
    expect(controller.getState().taskSteps[0]!.status).toBe('done');
  });

  it('cancelExecution sets flag', () => {
    controller.sendMessage('test');
    controller.cancelExecution();
    expect(controller.getState().isStreaming).toBe(false);
  });

  describe('think tag stripping', () => {
    it('streaming chunks with <think> tags produce clean display content', () => {
      controller.sendMessage('test');

      const chunkHandler = mockStream.onChunk.mock.calls[0]![0] as (chunk: string) => void;
      chunkHandler('<think>reasoning');
      chunkHandler('</think>The answer');
      chunkHandler(' is 42');

      const state = controller.getState();
      const assistantMsg = state.messages.find((m: UIMessage) => m.role === 'assistant');
      expect(assistantMsg?.content).toBe('The answer is 42');
    });

    it('unclosed think tag during streaming is hidden', () => {
      controller.sendMessage('test');

      const chunkHandler = mockStream.onChunk.mock.calls[0]![0] as (chunk: string) => void;
      chunkHandler('<think>still thinking...');

      let state = controller.getState();
      let assistantMsg = state.messages.find((m: UIMessage) => m.role === 'assistant');
      expect(assistantMsg?.content).toBe('');

      chunkHandler('</think>Final answer');

      state = controller.getState();
      assistantMsg = state.messages.find((m: UIMessage) => m.role === 'assistant');
      expect(assistantMsg?.content).toBe('Final answer');
    });

    it('normal content without think tags is unaffected', () => {
      controller.sendMessage('test');

      const chunkHandler = mockStream.onChunk.mock.calls[0]![0] as (chunk: string) => void;
      chunkHandler('Hello');
      chunkHandler(' world');

      const state = controller.getState();
      const assistantMsg = state.messages.find((m: UIMessage) => m.role === 'assistant');
      expect(assistantMsg?.content).toBe('Hello world');
    });
  });
});
