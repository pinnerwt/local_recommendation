import type { ChatMessage } from '../../features/browser-agent/chat-state.ts';
import { ChatState } from '../../features/browser-agent/chat-state.ts';
import type { TaskStep } from '../../features/browser-agent/intent-parser.ts';
import { stripThinkTags } from '../../infra/llm/strip-think-tags.ts';
import { createLogger } from '../../infra/logging/logger.ts';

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
  const chatLog = createLogger('sidebar:chat');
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

    chatLog.info('user message sent', { length: trimmed.length });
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
    chatLog.info('stream started', { messageCount: messagesForLlm.length });

    let accumulated = '';

    stream.onChunk((chunk: string) => {
      accumulated += chunk;
      contentOverrides.set(assistantMsg.id, stripThinkTags(accumulated));
      deps.onStateChange();
    });

    stream.onDone(() => {
      chatLog.info('stream completed', { responseLength: accumulated.length });
      isStreaming = false;
      currentStream = null;
      deps.onStateChange();
      void chatState.save();
    });

    stream.onError((err: string) => {
      chatLog.error('stream error', { error: err });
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
      chatLog.info('stream cancelled by user');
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

export const QUICK_ACTIONS: Array<{ label: string; prompt: string }> = [
  { label: 'Summarize this page', prompt: 'Summarize this page' },
  { label: 'Extract key points', prompt: 'Extract key points' },
  { label: 'Find all links', prompt: 'Find all links' },
  { label: 'Translate this page', prompt: 'Translate this page' },
];

export type DomainStateReason = 'unsupported-page' | 'no-tab' | 'error' | null;

export interface DomainState {
  domain: string | null;
  reason: DomainStateReason;
  whitelisted: boolean;
  muted: boolean;
  loading: boolean;
}

export const INITIAL_DOMAIN_STATE: DomainState = {
  domain: null,
  reason: null,
  whitelisted: false,
  muted: false,
  loading: true,
};

export interface DomainStateDeps {
  queryActiveTab: () => Promise<{ url?: string }[]>;
  isDomainWhitelisted: (domain: string) => Promise<boolean>;
  isDomainMuted: (domain: string) => Promise<boolean>;
}

export async function loadDomainState(deps: DomainStateDeps): Promise<DomainState> {
  const domainLog = createLogger('sidebar:domain');
  try {
    domainLog.debug('resolving domain state');
    const tabs = await deps.queryActiveTab();
    const tab = tabs[0];
    if (!tab?.url) {
      domainLog.debug('no active tab detected');
      return { domain: null, reason: 'no-tab', whitelisted: false, muted: false, loading: false };
    }

    let hostname: string;
    try {
      const parsed = new URL(tab.url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        domainLog.debug('unsupported page', { url: tab.url });
        return { domain: null, reason: 'unsupported-page', whitelisted: false, muted: false, loading: false };
      }
      hostname = parsed.hostname;
    } catch (e) {
      domainLog.debug('URL parse failed, treating as unsupported');
      return { domain: null, reason: 'unsupported-page', whitelisted: false, muted: false, loading: false };
    }

    const [whitelisted, muted] = await Promise.all([
      deps.isDomainWhitelisted(hostname),
      deps.isDomainMuted(hostname),
    ]);

    domainLog.debug('domain resolved', { domain: hostname, whitelisted, muted });
    return { domain: hostname, reason: null, whitelisted, muted, loading: false };
  } catch (e) {
    domainLog.error('domain resolution failed', e);
    return { domain: null, reason: 'error', whitelisted: false, muted: false, loading: false };
  }
}

export type DomainStripView =
  | { kind: 'loading' }
  | { kind: 'resolved'; domain: string; whitelisted: boolean; muted: boolean }
  | { kind: 'unsupported' }
  | { kind: 'no-tab' }
  | { kind: 'error' };

interface ChromeEvent<T extends (...args: never[]) => void> {
  addListener(callback: T): void;
  removeListener(callback: T): void;
}

export interface TabListenerDeps {
  onActivated: ChromeEvent<(...args: unknown[]) => void>;
  onUpdated: ChromeEvent<(...args: unknown[]) => void>;
  refresh: () => void;
}

export function setupTabListeners(deps: TabListenerDeps): () => void {
  const onActivated = () => deps.refresh();
  const onUpdated = (...args: unknown[]) => {
    const changeInfo = args[1] as { url?: string } | undefined;
    if (changeInfo?.url) deps.refresh();
  };
  deps.onActivated.addListener(onActivated);
  deps.onUpdated.addListener(onUpdated);
  return () => {
    deps.onActivated.removeListener(onActivated);
    deps.onUpdated.removeListener(onUpdated);
  };
}

export function getDomainStripView(state: DomainState): DomainStripView {
  if (state.loading) return { kind: 'loading' };
  if (state.domain) {
    return { kind: 'resolved', domain: state.domain, whitelisted: state.whitelisted, muted: state.muted };
  }
  switch (state.reason) {
    case 'unsupported-page': return { kind: 'unsupported' };
    case 'no-tab': return { kind: 'no-tab' };
    case 'error': return { kind: 'error' };
    default: return { kind: 'no-tab' };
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
