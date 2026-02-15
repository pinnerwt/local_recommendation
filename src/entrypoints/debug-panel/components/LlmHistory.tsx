import { useState, useEffect } from 'react';
import { sendMessage } from '../../../infra/messaging/rpc.ts';
import type { LlmHistoryEntry } from '../../../infra/messaging/contracts.ts';

export function LlmHistory() {
  const [entries, setEntries] = useState<LlmHistoryEntry[]>([]);

  useEffect(() => {
    void sendMessage('getLlmHistory', { limit: 50 }).then(setEntries);
  }, []);

  if (entries.length === 0) {
    return <p style={styles.empty}>No LLM calls recorded yet.</p>;
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void sendMessage('getLlmHistory', { limit: 50 }).then(setEntries)}
        style={styles.refreshButton}
      >
        Refresh
      </button>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>Time</th>
            <th style={styles.th}>Feature</th>
            <th style={styles.th}>Model</th>
            <th style={styles.th}>Duration</th>
            <th style={styles.th}>Tokens</th>
            <th style={styles.th}>Retries</th>
            <th style={styles.th}>Status</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, i) => (
            <tr key={`${entry.timestamp}-${i}`}>
              <td style={styles.td}>{new Date(entry.timestamp).toLocaleTimeString()}</td>
              <td style={styles.td}>{entry.featureId}</td>
              <td style={styles.td}>{entry.model}</td>
              <td style={styles.td}>{entry.durationMs}ms</td>
              <td style={styles.td}>{entry.inputTokens}\u2191 {entry.outputTokens}\u2193</td>
              <td style={styles.td}>{entry.retryCount}</td>
              <td style={{ ...styles.td, color: entry.error ? '#dc2626' : '#16a34a' }}>
                {entry.error ? '\u2717' : '\u2713'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  empty: { fontSize: 14, color: '#9ca3af', textAlign: 'center' as const, paddingTop: 40 },
  refreshButton: { marginBottom: 12, padding: '6px 14px', fontSize: 12, fontWeight: 500, border: 'none', borderRadius: 6, backgroundColor: '#3b82f6', color: '#fff', cursor: 'pointer' },
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 12, fontFamily: '"JetBrains Mono", monospace' },
  th: { textAlign: 'left' as const, padding: '6px 8px', borderBottom: '2px solid #e5e7eb', fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase' as const },
  td: { padding: '6px 8px', borderBottom: '1px solid #f3f4f6', color: '#374151' },
};
