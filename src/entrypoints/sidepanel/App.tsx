import { useState, useEffect, useRef, useCallback } from 'react';
import { createStreamPort, sendMessage } from '../../infra/messaging/rpc.ts';
import {
  createChatController,
  formatTimestamp,
  getMessageStyle,
  getStatusBadgeStyle,
  getDomainStripView,
  setupTabListeners,
  loadDomainState,
  QUICK_ACTIONS,
  INITIAL_DOMAIN_STATE,
  type ChatController,
  type DomainState,
} from './chat-controller.ts';

const FONT_STACK = '"DM Sans", "Outfit", "Source Sans 3", system-ui, sans-serif';

const panelStyles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    maxHeight: '100vh',
    backgroundColor: '#fff',
    fontFamily: FONT_STACK,
    overflow: 'hidden',
  },
  header: {
    padding: '14px 16px',
    borderBottom: '1px solid #e5e7eb',
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    flexShrink: 0,
  },
  headerDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
  },
  headerTitle: {
    margin: 0,
    fontSize: 15,
    fontWeight: 600,
    color: '#111827',
    letterSpacing: '-0.01em',
  },
  messageList: {
    flex: 1,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: '12px 16px',
  },
  messageWrapper: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  },
  timestamp: {
    fontSize: 10,
    color: '#9ca3af',
    paddingLeft: 4,
    paddingRight: 4,
  },
  emptyState: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    color: '#9ca3af',
    padding: 32,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    background: 'linear-gradient(135deg, #eff6ff, #f0fdf4)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 22,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 1.5,
  },
  inputBar: {
    display: 'flex',
    gap: 8,
    padding: '12px 16px',
    borderTop: '1px solid #e5e7eb',
    backgroundColor: '#fafafa',
    flexShrink: 0,
  },
  input: {
    flex: 1,
    border: '1px solid #d1d5db',
    borderRadius: 8,
    padding: '8px 12px',
    fontSize: 14,
    fontFamily: FONT_STACK,
    outline: 'none',
    backgroundColor: '#fff',
    color: '#111827',
    transition: 'border-color 0.15s',
  },
  sendButton: {
    backgroundColor: '#3b82f6',
    color: '#fff',
    border: 'none',
    borderRadius: 8,
    padding: '8px 16px',
    fontSize: 14,
    fontWeight: 500,
    cursor: 'pointer',
    fontFamily: FONT_STACK,
    transition: 'background-color 0.15s',
    flexShrink: 0,
  },
  cancelButton: {
    backgroundColor: '#ef4444',
    color: '#fff',
    border: 'none',
    borderRadius: 6,
    padding: '4px 12px',
    fontSize: 12,
    fontWeight: 500,
    cursor: 'pointer',
    fontFamily: FONT_STACK,
    marginTop: 6,
  },
  taskStepsContainer: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    padding: '8px 0',
  },
  taskStep: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: 4,
    fontSize: 13,
    color: '#374151',
  },
  streamingDot: {
    display: 'inline-block',
    width: 6,
    height: 6,
    borderRadius: '50%',
    backgroundColor: '#3b82f6',
    marginLeft: 2,
  },
  gearButton: {
    marginLeft: 'auto',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: 4,
    borderRadius: 4,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'opacity 0.15s',
  },
  domainStrip: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 16px',
    borderBottom: '1px solid #e5e7eb',
    backgroundColor: '#fafafa',
    flexShrink: 0,
  },
  domainName: {
    fontSize: 12,
    color: '#6b7280',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: 140,
  },
  domainActions: {
    display: 'flex',
    gap: 6,
  },
  domainButton: {
    border: 'none',
    borderRadius: 4,
    color: '#fff',
    fontSize: 11,
    fontWeight: 500,
    padding: '3px 10px',
    cursor: 'pointer',
    fontFamily: FONT_STACK,
  },
  quickActionsGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    marginTop: 4,
  },
  quickActionButton: {
    backgroundColor: '#f3f4f6',
    color: '#374151',
    border: '1px solid #e5e7eb',
    borderRadius: 16,
    padding: '6px 14px',
    fontSize: 13,
    fontWeight: 500,
    fontFamily: FONT_STACK,
    transition: 'background-color 0.15s, border-color 0.15s',
  },
};

function useForceUpdate(): () => void {
  const [, setTick] = useState(0);
  return useCallback(() => setTick((t) => t + 1), []);
}

export default function App() {
  const forceUpdate = useForceUpdate();
  const controllerRef = useRef<ChatController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [domainState, setDomainState] = useState<DomainState>(INITIAL_DOMAIN_STATE);

  const refreshDomainState = useCallback(async () => {
    const state = await loadDomainState({
      queryActiveTab: () => chrome.tabs.query({ active: true, currentWindow: true }),
      isDomainWhitelisted: (domain) => sendMessage('isDomainWhitelisted', { domain }),
      isDomainMuted: (domain) => sendMessage('isDomainMuted', { domain }),
    });
    setDomainState(state);
  }, []);

  if (!controllerRef.current) {
    controllerRef.current = createChatController({
      loadSession: async () => {
        const result = await chrome.storage.session.get('chat-messages');
        const messages = result['chat-messages'];
        return Array.isArray(messages) ? messages : [];
      },
      saveSession: async (messages) => {
        await chrome.storage.session.set({ 'chat-messages': messages });
      },
      createStream: () => createStreamPort('browser-agent-stream'),
      onStateChange: forceUpdate,
    });
  }

  const ctrl = controllerRef.current;
  const state = ctrl.getState();

  useEffect(() => {
    void ctrl.load();
    void refreshDomainState();
  }, [ctrl, refreshDomainState]);

  useEffect(() => {
    const handler = () => {
      if (document.visibilityState === 'visible') {
        void refreshDomainState();
      }
    };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [refreshDomainState]);

  useEffect(() => {
    return setupTabListeners({
      onActivated: chrome.tabs.onActivated,
      onUpdated: chrome.tabs.onUpdated,
      refresh: () => void refreshDomainState(),
    });
  }, [refreshDomainState]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.messages.length]);

  async function handleToggleDomain() {
    if (!domainState.domain) return;
    const nowWhitelisted = await sendMessage('toggleDomain', { domain: domainState.domain });
    setDomainState((prev) => ({ ...prev, whitelisted: nowWhitelisted, muted: false, reason: null }));
  }

  async function handleMuteDomain() {
    if (!domainState.domain) return;
    await sendMessage('muteDomain', { domain: domainState.domain, durationMs: 3_600_000 });
    setDomainState((prev) => ({ ...prev, muted: true, reason: null }));
  }

  function handleOpenSettings() {
    chrome.runtime.openOptionsPage();
  }

  function handleSubmit() {
    const text = inputValue;
    setInputValue('');
    ctrl.sendMessage(text);
    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  return (
    <div style={panelStyles.container}>
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 1; }
        }
        input::placeholder { color: #9ca3af; }
        input:focus { border-color: #3b82f6 !important; }
        button:hover { filter: brightness(0.92); }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #d1d5db; border-radius: 2px; }
      `}</style>

      <div style={panelStyles.header}>
        <div style={panelStyles.headerDot} />
        <h1 style={panelStyles.headerTitle}>Browser Agent</h1>
        <button
          onClick={handleOpenSettings}
          style={panelStyles.gearButton}
          aria-label="Settings"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M6.5 1L6.1 2.8C5.7 2.9 5.3 3.1 5 3.4L3.2 2.8L1.7 5.4L3.1 6.7C3 7 3 7.2 3 7.5C3 7.8 3 8 3.1 8.3L1.7 9.6L3.2 12.2L5 11.6C5.3 11.9 5.7 12.1 6.1 12.2L6.5 14H9.5L9.9 12.2C10.3 12.1 10.7 11.9 11 11.6L12.8 12.2L14.3 9.6L12.9 8.3C13 8 13 7.8 13 7.5C13 7.2 13 7 12.9 6.7L14.3 5.4L12.8 2.8L11 3.4C10.7 3.1 10.3 2.9 9.9 2.8L9.5 1H6.5ZM8 5.5C9.1 5.5 10 6.4 10 7.5C10 8.6 9.1 9.5 8 9.5C6.9 9.5 6 8.6 6 7.5C6 6.4 6.9 5.5 8 5.5Z" fill="#6b7280" />
          </svg>
        </button>
      </div>

      <div style={panelStyles.domainStrip}>
        {(() => {
          const view = getDomainStripView(domainState);
          switch (view.kind) {
            case 'loading':
              return (
                <span style={{ fontSize: 12, color: '#9ca3af' }}>
                  <span style={{ ...panelStyles.streamingDot, animation: 'pulse 1.2s ease-in-out infinite', marginRight: 6 }} />
                  Detecting page...
                </span>
              );
            case 'resolved':
              return (
                <>
                  <span style={panelStyles.domainName}>{view.domain}</span>
                  <div style={panelStyles.domainActions}>
                    <button
                      onClick={handleToggleDomain}
                      style={{
                        ...panelStyles.domainButton,
                        backgroundColor: view.whitelisted ? '#ef4444' : '#22c55e',
                      }}
                    >
                      {view.whitelisted ? 'Disable' : 'Enable'}
                    </button>
                    {view.whitelisted && !view.muted && (
                      <button
                        onClick={handleMuteDomain}
                        style={{ ...panelStyles.domainButton, backgroundColor: '#f59e0b' }}
                      >
                        Mute 1h
                      </button>
                    )}
                  </div>
                </>
              );
            case 'unsupported':
              return <span style={{ fontSize: 12, color: '#9ca3af' }}>Not available on this page</span>;
            case 'no-tab':
              return <span style={{ fontSize: 12, color: '#9ca3af' }}>No active tab detected</span>;
            case 'error':
              return (
                <>
                  <span style={{ fontSize: 12, color: '#ef4444' }}>Could not detect page</span>
                  <button
                    onClick={() => void refreshDomainState()}
                    style={{ ...panelStyles.domainButton, backgroundColor: '#6b7280' }}
                  >
                    Retry
                  </button>
                </>
              );
          }
        })()}
      </div>

      {state.messages.length === 0 ? (
        <div style={panelStyles.emptyState}>
          <div style={panelStyles.emptyIcon}>
            <span role="img" aria-label="wave">&#x1F44B;</span>
          </div>
          <div style={panelStyles.emptyText}>
            What can I help you with?
          </div>
          <div style={panelStyles.quickActionsGrid}>
            {QUICK_ACTIONS.map((action) => (
              <button
                key={action.label}
                onClick={() => ctrl.sendMessage(action.prompt)}
                disabled={state.isStreaming}
                style={{
                  ...panelStyles.quickActionButton,
                  opacity: state.isStreaming ? 0.5 : 1,
                  cursor: state.isStreaming ? 'not-allowed' : 'pointer',
                }}
              >
                {action.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div style={panelStyles.messageList}>
          {state.messages.map((msg) => (
            <div
              key={msg.id}
              style={{
                ...panelStyles.messageWrapper,
                alignItems:
                  msg.role === 'user'
                    ? 'flex-end'
                    : msg.role === 'system'
                      ? 'center'
                      : 'flex-start',
              }}
            >
              <div style={getMessageStyle(msg.role)}>
                {msg.content}
                {state.isStreaming &&
                  msg.role === 'assistant' &&
                  msg.id === state.messages[state.messages.length - 1]?.id && (
                    <span style={{
                      ...panelStyles.streamingDot,
                      animation: 'pulse 1.2s ease-in-out infinite',
                    }} />
                  )}
              </div>
              <span
                style={{
                  ...panelStyles.timestamp,
                  textAlign:
                    msg.role === 'user'
                      ? 'right'
                      : msg.role === 'system'
                        ? 'center'
                        : 'left',
                }}
              >
                {formatTimestamp(msg.timestamp)}
              </span>
            </div>
          ))}

          {state.taskSteps.length > 0 && (
            <div style={panelStyles.taskStepsContainer}>
              {state.taskSteps.map((step) => (
                <div key={step.id} style={panelStyles.taskStep}>
                  <span style={getStatusBadgeStyle(step.status)} />
                  <span>{step.description}</span>
                </div>
              ))}
              {state.isStreaming && (
                <button
                  onClick={() => ctrl.cancelExecution()}
                  style={panelStyles.cancelButton}
                >
                  Cancel
                </button>
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      )}

      <div style={panelStyles.inputBar}>
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a command..."
          style={panelStyles.input}
          disabled={state.isStreaming}
        />
        <button
          onClick={handleSubmit}
          style={{
            ...panelStyles.sendButton,
            opacity: state.isStreaming ? 0.5 : 1,
          }}
          disabled={state.isStreaming}
        >
          Send
        </button>
      </div>
    </div>
  );
}
