import { useState } from 'react';
import { LogViewer } from './components/LogViewer.tsx';
import { ActiveFeatures } from './components/ActiveFeatures.tsx';
import { StorageInspector } from './components/StorageInspector.tsx';
import { LlmHistory } from './components/LlmHistory.tsx';
import { PerfMetrics } from './components/PerfMetrics.tsx';

type TabId = 'logs' | 'features' | 'storage' | 'llm-history' | 'performance';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'logs', label: 'Logs' },
  { id: 'features', label: 'Active Features' },
  { id: 'storage', label: 'Storage' },
  { id: 'llm-history', label: 'LLM History' },
  { id: 'performance', label: 'Performance' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('logs');

  return (
    <div style={styles.page}>
      <h1 style={styles.pageTitle}>Debug Panel</h1>
      <nav style={styles.tabBar}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            style={{
              ...styles.tabButton,
              ...(activeTab === tab.id ? styles.tabActive : {}),
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>
      <div style={styles.tabContent}>
        {activeTab === 'logs' && <LogViewer />}
        {activeTab === 'features' && <ActiveFeatures />}
        {activeTab === 'storage' && <StorageInspector />}
        {activeTab === 'llm-history' && <LlmHistory />}
        {activeTab === 'performance' && <PerfMetrics />}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    maxWidth: 900,
    margin: '0 auto',
    padding: 24,
    backgroundColor: '#f9fafb',
    minHeight: '100vh',
    fontFamily: '"JetBrains Mono", "Fira Code", "Source Code Pro", monospace',
  },
  pageTitle: {
    fontSize: 24,
    fontWeight: 700,
    margin: '0 0 16px 0',
    color: '#111827',
    letterSpacing: '-0.02em',
  },
  tabBar: {
    display: 'flex',
    gap: 0,
    borderBottom: '2px solid #e5e7eb',
    marginBottom: 16,
  },
  tabButton: {
    padding: '10px 16px',
    fontSize: 13,
    fontWeight: 500,
    border: 'none',
    borderBottom: '2px solid transparent',
    backgroundColor: 'transparent',
    color: '#6b7280',
    cursor: 'pointer',
    marginBottom: -2,
    transition: 'color 0.15s, border-color 0.15s',
  },
  tabActive: {
    color: '#3b82f6',
    borderBottomColor: '#3b82f6',
    fontWeight: 600,
  },
  tabContent: {
    backgroundColor: '#fff',
    borderRadius: 8,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    padding: 20,
    minHeight: 400,
  },
};
