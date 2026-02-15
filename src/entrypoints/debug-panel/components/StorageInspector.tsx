import { useState, useEffect } from 'react';

interface StorageItem {
  key: string;
  value: string;
  scope: string;
}

export function StorageInspector() {
  const [items, setItems] = useState<StorageItem[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    void loadStorage();
  }, []);

  async function loadStorage() {
    const result: StorageItem[] = [];
    try {
      const local = await chrome.storage.local.get(undefined);
      for (const [key, value] of Object.entries(local)) {
        result.push({ key, value: JSON.stringify(value, null, 2), scope: 'local' });
      }
    } catch {}
    try {
      const session = await chrome.storage.session.get(undefined);
      for (const [key, value] of Object.entries(session)) {
        result.push({ key, value: JSON.stringify(value, null, 2), scope: 'session' });
      }
    } catch {}
    setItems(result.sort((a, b) => a.key.localeCompare(b.key)));
  }

  function toggleExpand(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (items.length === 0) {
    return <p style={styles.empty}>No storage items found.</p>;
  }

  return (
    <div>
      <button type="button" onClick={() => void loadStorage()} style={styles.refreshButton}>Refresh</button>
      <div style={styles.list}>
        {items.map((item) => {
          const isLong = item.value.length > 1000;
          const isOpen = expanded.has(item.key);
          const display = isLong && !isOpen ? item.value.slice(0, 1000) + '...' : item.value;
          return (
            <div key={item.key} style={styles.item}>
              <div style={styles.itemHeader}>
                <span style={styles.scope}>{item.scope}</span>
                <span style={styles.key}>{item.key}</span>
              </div>
              <pre style={styles.value}>{display}</pre>
              {isLong && (
                <button type="button" onClick={() => toggleExpand(item.key)} style={styles.expandButton}>
                  {isOpen ? 'Collapse' : 'Expand'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  empty: { fontSize: 14, color: '#9ca3af', textAlign: 'center' as const, paddingTop: 40 },
  refreshButton: { marginBottom: 12, padding: '6px 14px', fontSize: 12, fontWeight: 500, border: 'none', borderRadius: 6, backgroundColor: '#3b82f6', color: '#fff', cursor: 'pointer' },
  list: { border: '1px solid #e5e7eb', borderRadius: 6, overflow: 'hidden' },
  item: { padding: '10px 12px', borderBottom: '1px solid #f3f4f6' },
  itemHeader: { display: 'flex', gap: 8, marginBottom: 4 },
  scope: { fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 4, backgroundColor: '#e0f2fe', color: '#0369a1' },
  key: { fontSize: 12, fontWeight: 600, color: '#111827', fontFamily: '"JetBrains Mono", monospace' },
  value: { fontSize: 11, color: '#6b7280', fontFamily: '"JetBrains Mono", monospace', margin: 0, whiteSpace: 'pre-wrap' as const, maxHeight: 200, overflowY: 'auto' as const },
  expandButton: { marginTop: 4, padding: '2px 8px', fontSize: 11, border: '1px solid #d1d5db', borderRadius: 4, backgroundColor: '#f9fafb', color: '#374151', cursor: 'pointer' },
};
