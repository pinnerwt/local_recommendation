import type { ChatMessage } from '../../features/browser-agent/chat-state.ts';
import { ChatState } from '../../features/browser-agent/chat-state.ts';
import type { TaskStep } from '../../features/browser-agent/intent-parser.ts';

export interface UIMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export interface StreamConnection {
  send(data: unknown): void;
  onChunk(handler: (chunk: string) => void): void;
  onDone(handler: () => void): void;
  onError(handler: (error: string) => void): void;
  disconnect(): void;
}

interface ChatControllerState {
  messages: UIMessage[];
  isStreaming: boolean;
  taskSteps: TaskStep[];
}

export interface ChatControllerDeps {
  loadSession: () => Promise<ChatMessage[]>;
  saveSession: (messages: ChatMessage[]) => Promise<void>;
  createStream: () => StreamConnection;
  onStateChange: () => void;
}

export interface ChatController {
  getState: () => ChatControllerState;
  sendMessage: (text: string) => void;
  load: () => Promise<void>;
  setTaskSteps: (steps: TaskStep[]) => void;
  updateStepStatus: (stepId: string, status: TaskStep['status']) => void;
  cancelExecution: () => void;
}

export function createChatController(deps: ChatControllerDeps): ChatController {
  const chatState = new ChatState({
    loadSession: deps.loadSession,
    saveSession: deps.saveSession,
  });

  let isStreaming = false;
  let taskSteps: TaskStep[] = [];
  let currentStream: StreamConnection | null = null;
  const contentOverrides = new Map<string, string>();

  function getState(): ChatControllerState {
    const messages = chatState.getHistory().map((m) => ({
      id: m.id,
      role: m.role,
      content: contentOverrides.has(m.id) ? contentOverrides.get(m.id)! : m.content,
      timestamp: m.timestamp,
    }));

    return {
      messages,
      isStreaming,
      taskSteps: taskSteps.map((s) => ({ ...s, params: { ...s.params } })),
    };
  }

  function sendMessage(text: string): void {
    const trimmed = text.trim();
    if (trimmed.length === 0) return;

    chatState.addMessage('user', trimmed);
    const assistantMsg = chatState.addMessage('assistant', '');
    contentOverrides.set(assistantMsg.id, '');
    isStreaming = true;
    deps.onStateChange();

    const stream = deps.createStream();
    currentStream = stream;

    const history = chatState.getHistory();
    const messagesForLlm = history
      .filter((m) => m.id !== assistantMsg.id)
      .map((m) => ({ role: m.role, content: m.content }));

    stream.send({ messages: messagesForLlm, featureId: 'browser-agent' });

    let accumulated = '';

    stream.onChunk((chunk: string) => {
      accumulated += chunk;
      contentOverrides.set(assistantMsg.id, accumulated);
      deps.onStateChange();
    });

    stream.onDone(() => {
      isStreaming = false;
      currentStream = null;
      deps.onStateChange();
      void chatState.save();
    });

    stream.onError((err: string) => {
      contentOverrides.set(assistantMsg.id, `Error: ${err}`);
      isStreaming = false;
      currentStream = null;
      deps.onStateChange();
    });
  }

  async function load(): Promise<void> {
    await chatState.load();
    deps.onStateChange();
  }

  function setTaskSteps(steps: TaskStep[]): void {
    taskSteps = steps.map((s) => ({ ...s, params: { ...s.params } }));
    deps.onStateChange();
  }

  function updateStepStatus(stepId: string, status: TaskStep['status']): void {
    const step = taskSteps.find((s) => s.id === stepId);
    if (step) {
      step.status = status;
      deps.onStateChange();
    }
  }

  function cancelExecution(): void {
    if (currentStream) {
      currentStream.disconnect();
      currentStream = null;
    }
    isStreaming = false;
    deps.onStateChange();
  }

  return {
    getState,
    sendMessage,
    load,
    setTaskSteps,
    updateStepStatus,
    cancelExecution,
  };
}

export function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function getMessageStyle(
  role: 'user' | 'assistant' | 'system',
): React.CSSProperties {
  const base: React.CSSProperties = {
    maxWidth: '80%',
    padding: '10px 14px',
    marginBottom: 4,
    fontSize: 14,
    lineHeight: 1.5,
    wordBreak: 'break-word',
  };

  switch (role) {
    case 'user':
      return {
        ...base,
        backgroundColor: '#3b82f6',
        color: '#fff',
        alignSelf: 'flex-end',
        borderRadius: '12px 12px 0 12px',
      };
    case 'assistant':
      return {
        ...base,
        backgroundColor: '#f3f4f6',
        color: '#1f2937',
        alignSelf: 'flex-start',
        borderRadius: '12px 12px 12px 0',
      };
    case 'system':
      return {
        ...base,
        backgroundColor: 'transparent',
        color: '#9ca3af',
        alignSelf: 'center',
        textAlign: 'center',
        fontStyle: 'italic',
        fontSize: 12,
      };
  }
}

const STATUS_COLORS: Record<string, string> = {
  pending: '#9ca3af',
  running: '#3b82f6',
  done: '#22c55e',
  failed: '#ef4444',
};

export function getStatusBadgeStyle(
  status: string,
): React.CSSProperties {
  return {
    display: 'inline-block',
    width: 10,
    height: 10,
    borderRadius: '50%',
    backgroundColor: STATUS_COLORS[status] ?? '#9ca3af',
    flexShrink: 0,
  };
}
