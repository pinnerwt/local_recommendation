import { useState, useEffect } from 'react';
import { sendMessage } from '../../../infra/messaging/rpc.ts';
import type { PerformanceMetric } from '../../../infra/messaging/contracts.ts';

export function computeStats(entries: PerformanceMetric[]) {
  const grouped: Record<string, number[]> = {};
  for (const entry of entries) {
    if (!grouped[entry.operation]) grouped[entry.operation] = [];
    grouped[entry.operation]!.push(entry.durationMs);
  }
  return Object.entries(grouped).map(([operation, durations]) => ({
    operation,
    count: durations.length,
    avg: Math.round(durations.reduce((a, b) => a + b, 0) / durations.length),
    min: Math.min(...durations),
    max: Math.max(...durations),
  }));
}

export function PerfMetrics() {
  const [entries, setEntries] = useState<PerformanceMetric[]>([]);

  useEffect(() => {
    void sendMessage('getPerformanceMetrics', { limit: 100 }).then(setEntries);
  }, []);

  if (entries.length === 0) {
    return <p style={styles.empty}>No performance metrics recorded yet.</p>;
  }

  const stats = computeStats(entries);

  return (
    <div>
      <button
        type="button"
        onClick={() => void sendMessage('getPerformanceMetrics', { limit: 100 }).then(setEntries)}
        style={styles.refreshButton}
      >
        Refresh
      </button>
      <h3 style={styles.subheading}>Summary</h3>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>Operation</th>
            <th style={styles.th}>Count</th>
            <th style={styles.th}>Avg</th>
            <th style={styles.th}>Min</th>
            <th style={styles.th}>Max</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((row) => (
            <tr key={row.operation}>
              <td style={styles.td}>{row.operation}</td>
              <td style={styles.td}>{row.count}</td>
              <td style={styles.td}>{row.avg}ms</td>
              <td style={styles.td}>{row.min}ms</td>
              <td style={styles.td}>{row.max}ms</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 style={{ ...styles.subheading, marginTop: 20 }}>Recent Entries</h3>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>Time</th>
            <th style={styles.th}>Operation</th>
            <th style={styles.th}>Duration</th>
            <th style={styles.th}>Metadata</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, i) => (
            <tr key={`${entry.timestamp}-${i}`}>
              <td style={styles.td}>{new Date(entry.timestamp).toLocaleTimeString()}</td>
              <td style={styles.td}>{entry.operation}</td>
              <td style={styles.td}>{entry.durationMs}ms</td>
              <td style={styles.td}>{entry.metadata ? JSON.stringify(entry.metadata) : '\u2014'}</td>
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
  subheading: { fontSize: 14, fontWeight: 600, color: '#374151', margin: '0 0 8px 0' },
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 12, fontFamily: '"JetBrains Mono", monospace' },
  th: { textAlign: 'left' as const, padding: '6px 8px', borderBottom: '2px solid #e5e7eb', fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase' as const },
  td: { padding: '6px 8px', borderBottom: '1px solid #f3f4f6', color: '#374151' },
};
