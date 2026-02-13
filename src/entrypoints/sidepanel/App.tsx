import { useState, useEffect, useRef, useCallback } from 'react';
import { createStreamPort } from '../../infra/messaging/rpc.ts';
import {
  createChatController,
  formatTimestamp,
  getMessageStyle,
  getStatusBadgeStyle,
  type ChatController,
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
  }, [ctrl]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.messages.length]);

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
      </div>

      {state.messages.length === 0 ? (
        <div style={panelStyles.emptyState}>
          <div style={panelStyles.emptyIcon}>
            <span role="img" aria-label="wave">&#x1F44B;</span>
          </div>
          <div style={panelStyles.emptyText}>
            Type a command to get started.<br />
            Try &ldquo;Summarize this page&rdquo;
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
