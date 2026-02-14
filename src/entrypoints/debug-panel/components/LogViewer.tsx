import { useState, useEffect } from 'react';
import { sendMessage } from '../../../infra/messaging/rpc.ts';

type LogLevel = 'all' | 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  level: string;
  component: string;
  message: string;
  data?: unknown;
  timestamp: number;
}

export function LogViewer() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [levelFilter, setLevelFilter] = useState<LogLevel>('all');
  const [componentFilter, setComponentFilter] = useState('');

  useEffect(() => {
    void sendMessage('getDebugLogs').then(setLogs);
  }, []);

  const filtered = logs.filter((entry) => {
    if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
    if (componentFilter && !entry.component.includes(componentFilter)) return false;
    return true;
  }).reverse();

  if (logs.length === 0) {
    return <p style={styles.empty}>No debug logs yet. Enable debug mode in Settings → Developer.</p>;
  }

  return (
    <div>
      <div style={styles.filterBar}>
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value as LogLevel)}
          style={styles.select}
        >
          <option value="all">All Levels</option>
          <option value="debug">Debug</option>
          <option value="info">Info</option>
          <option value="warn">Warn</option>
          <option value="error">Error</option>
        </select>
        <input
          type="text"
          placeholder="Filter by component..."
          value={componentFilter}
          onChange={(e) => setComponentFilter(e.target.value)}
          style={styles.input}
        />
        <button
          type="button"
          onClick={() => void sendMessage('getDebugLogs').then(setLogs)}
          style={styles.refreshButton}
        >
          Refresh
        </button>
      </div>
      <div style={styles.logList}>
        {filtered.map((entry, i) => (
          <div key={`${entry.timestamp}-${i}`} style={{ ...styles.logEntry, ...levelStyles[entry.level] }}>
            <span style={styles.logTime}>{new Date(entry.timestamp).toLocaleTimeString()}</span>
            <span style={styles.logLevel}>{entry.level.toUpperCase()}</span>
            <span style={styles.logComponent}>{entry.component}</span>
            <span style={styles.logMessage}>{entry.message}</span>
          </div>
        ))}
      </div>
      <p style={styles.count}>{filtered.length} of {logs.length} entries</p>
    </div>
  );
}

const levelStyles: Record<string, React.CSSProperties> = {
  error: { borderLeftColor: '#ef4444' },
  warn: { borderLeftColor: '#f59e0b' },
  info: { borderLeftColor: '#3b82f6' },
  debug: { borderLeftColor: '#6b7280' },
};

const styles: Record<string, React.CSSProperties> = {
  empty: { fontSize: 14, color: '#9ca3af', textAlign: 'center' as const, paddingTop: 40 },
  filterBar: { display: 'flex', gap: 8, marginBottom: 12 },
  select: { padding: '6px 10px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 6 },
  input: { flex: 1, padding: '6px 10px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 6 },
  refreshButton: { padding: '6px 14px', fontSize: 12, fontWeight: 500, border: 'none', borderRadius: 6, backgroundColor: '#3b82f6', color: '#fff', cursor: 'pointer' },
  logList: { maxHeight: 500, overflowY: 'auto' as const, border: '1px solid #e5e7eb', borderRadius: 6 },
  logEntry: { display: 'flex', gap: 8, padding: '6px 10px', borderBottom: '1px solid #f3f4f6', borderLeft: '3px solid #e5e7eb', fontSize: 12, fontFamily: '"JetBrains Mono", monospace' },
  logTime: { color: '#9ca3af', whiteSpace: 'nowrap' as const },
  logLevel: { fontWeight: 600, width: 44, flexShrink: 0 },
  logComponent: { color: '#6b7280', whiteSpace: 'nowrap' as const },
  logMessage: { color: '#111827', flex: 1 },
  count: { fontSize: 11, color: '#9ca3af', marginTop: 8 },
};
