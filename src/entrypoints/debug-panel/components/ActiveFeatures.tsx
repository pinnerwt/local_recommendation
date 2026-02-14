import { useState, useEffect } from 'react';
import { sendMessage } from '../../../infra/messaging/rpc.ts';
import type { DebugState } from '../../../infra/messaging/contracts.ts';

export function ActiveFeatures() {
  const [state, setState] = useState<DebugState | null>(null);

  useEffect(() => {
    void sendMessage('getDebugState').then(setState);
  }, []);

  if (!state) return <p style={styles.loading}>Loading...</p>;

  return (
    <div>
      <div style={styles.summaryRow}>
        <div style={styles.summaryItem}>
          <span style={styles.summaryLabel}>Tier</span>
          <span style={styles.summaryValue}>{state.subscriptionTier}</span>
        </div>
        <div style={styles.summaryItem}>
          <span style={styles.summaryLabel}>LLM</span>
          <span style={{ ...styles.summaryValue, color: state.llmConfigured ? '#16a34a' : '#dc2626' }}>
            {state.llmConfigured ? 'Configured' : 'Not Configured'}
          </span>
        </div>
        <div style={styles.summaryItem}>
          <span style={styles.summaryLabel}>Filter</span>
          <span style={styles.summaryValue}>{state.filterMode} ({state.domainCount})</span>
        </div>
      </div>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>Feature</th>
            <th style={styles.th}>Enabled</th>
            <th style={styles.th}>Gated</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(state.features).map(([id, info]) => (
            <tr key={id}>
              <td style={styles.td}>{id}</td>
              <td style={styles.td}>{info.enabled ? '\u2713' : '\u2717'}</td>
              <td style={styles.td}>{info.gated ? '\uD83D\uDD12' : '\u2014'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  loading: { fontSize: 14, color: '#9ca3af', textAlign: 'center' as const, paddingTop: 40 },
  summaryRow: { display: 'flex', gap: 24, marginBottom: 16, padding: '12px 0', borderBottom: '1px solid #e5e7eb' },
  summaryItem: { display: 'flex', flexDirection: 'column' as const },
  summaryLabel: { fontSize: 11, color: '#9ca3af', fontWeight: 500, textTransform: 'uppercase' as const, letterSpacing: '0.05em' },
  summaryValue: { fontSize: 16, fontWeight: 600, color: '#111827' },
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 13 },
  th: { textAlign: 'left' as const, padding: '6px 8px', borderBottom: '2px solid #e5e7eb', fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase' as const },
  td: { padding: '6px 8px', borderBottom: '1px solid #f3f4f6', color: '#374151' },
};
