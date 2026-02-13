import { useState, useEffect } from 'react';
import { sendMessage } from '../../infra/messaging/rpc.ts';

const MUTE_DURATION_MS = 3_600_000;

export default function App() {
  const [domain, setDomain] = useState<string | null>(null);
  const [whitelisted, setWhitelisted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void loadCurrentState();
  }, []);

  async function loadCurrentState() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url) return;

      const hostname = new URL(tab.url).hostname;
      setDomain(hostname);

      const [isWhitelisted, isMuted] = await Promise.all([
        sendMessage('isDomainWhitelisted', { domain: hostname }),
        sendMessage('isDomainMuted', { domain: hostname }),
      ]);

      setWhitelisted(isWhitelisted);
      setMuted(isMuted);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggle() {
    if (!domain) return;
    const nowWhitelisted = await sendMessage('toggleDomain', { domain });
    setWhitelisted(nowWhitelisted);
  }

  async function handleMute() {
    if (!domain) return;
    await sendMessage('muteDomain', { domain, durationMs: MUTE_DURATION_MS });
    setMuted(true);
  }

  if (loading) {
    return <div style={styles.container}><p>Loading...</p></div>;
  }

  if (!domain) {
    return <div style={styles.container}><p>No active tab.</p></div>;
  }

  return (
    <div style={styles.container}>
      <h2 style={styles.title}>This Is All You Need</h2>
      <p style={styles.domain}>{domain}</p>

      <div style={styles.status}>
        <span style={{
          ...styles.badge,
          backgroundColor: whitelisted ? '#22c55e' : '#6b7280',
        }}>
          {whitelisted ? 'Active' : 'Inactive'}
        </span>
        {muted && <span style={{ ...styles.badge, backgroundColor: '#f59e0b' }}>Muted</span>}
      </div>

      <button
        onClick={handleToggle}
        style={{
          ...styles.button,
          backgroundColor: whitelisted ? '#ef4444' : '#3b82f6',
        }}
      >
        {whitelisted ? 'Disable on this domain' : 'Enable on this domain'}
      </button>

      {whitelisted && !muted && (
        <button onClick={handleMute} style={{ ...styles.button, backgroundColor: '#f59e0b' }}>
          Mute for 1 hour
        </button>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    width: 280,
    padding: 16,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  title: {
    margin: '0 0 4px 0',
    fontSize: 16,
    fontWeight: 600,
  },
  domain: {
    margin: '0 0 12px 0',
    fontSize: 13,
    color: '#6b7280',
    wordBreak: 'break-all',
  },
  status: {
    display: 'flex',
    gap: 6,
    marginBottom: 12,
  },
  badge: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 12,
    fontSize: 11,
    fontWeight: 600,
    color: '#fff',
  },
  button: {
    display: 'block',
    width: '100%',
    padding: '8px 12px',
    marginBottom: 8,
    border: 'none',
    borderRadius: 6,
    color: '#fff',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  },
};
