import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  createChatController,
  formatTimestamp,
  getMessageStyle,
  getStatusBadgeStyle,
  type ChatController,
  type UIMessage,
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
});
