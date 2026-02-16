import { useState, useEffect, useRef } from 'react';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import {
  createLlmConfigSection,
  maskApiKey,
  type LlmConfigState,
} from './components/LlmConfigSection.ts';
import {
  createFeatureTogglesSection,
  ALL_FEATURES,
  type FeatureId,
} from './components/FeatureTogglesSection.ts';
import {
  createDomainFilterSection,
  filterDomains,
  isValidDomain,
} from './components/DomainFilterSection.ts';
import { createColorPickerSection } from './components/ColorPickerSection.ts';
import {
  createExtractionPlanSection,
  validatePlanJson,
  type ExtractionPlanEntry,
} from './components/ExtractionPlanSection.ts';
import {
  createTokenUsageSection,
  aggregateUsage,
  type TokenUsageEntry,
} from './components/TokenUsageSection.ts';
import { createDeveloperSection } from './components/DeveloperSection.ts';
import { PREMIUM_FEATURES } from '../../infra/subscription/constants.ts';
import type { SubscriptionStatus } from '../../infra/subscription/types.ts';
import { SubscriptionSectionUI } from './sections/SubscriptionSection.tsx';
import {
  SECTION_DEFINITIONS,
  FEATURE_LABELS,
  PERIOD_OPTIONS,
  createSectionDeps,
  type SectionId,
} from './section-config.ts';

export {
  SECTION_DEFINITIONS,
  FEATURE_LABELS,
  PERIOD_OPTIONS,
  createSectionDeps,
  type SectionId,
};

function CollapsibleSection({
  title,
  defaultExpanded = true,
  children,
}: {
  title: string;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <div style={styles.card}>
      <button
        onClick={() => setExpanded((prev) => !prev)}
        style={styles.sectionHeader}
        type="button"
      >
        <h2 style={styles.sectionTitle}>{title}</h2>
        <span style={styles.chevron}>{expanded ? '▼' : '▶'}</span>
      </button>
      {expanded && <div style={styles.sectionBody}>{children}</div>}
    </div>
  );
}

function LlmConfigUI() {
  const controllerRef = useRef(
    createLlmConfigSection(createSectionDeps('llm-config', sendMessage)),
  );
  const [state, setState] = useState<LlmConfigState>(controllerRef.current.getState());

  useEffect(() => {
    void controllerRef.current.load().then(setState);
  }, []);

  function syncState() {
    setState(controllerRef.current.getState());
  }

  return (
    <div style={styles.fieldGroup}>
      <label style={styles.label}>
        URL
        <input
          type="text"
          placeholder="https://api.openai.com/v1"
          value={state.url}
          onChange={(e) => {
            controllerRef.current.update({ url: e.target.value });
            syncState();
          }}
          style={styles.input}
        />
      </label>
      <label style={styles.label}>
        API Key
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type={state.apiKeyRevealed ? 'text' : 'password'}
            value={state.apiKey}
            onChange={(e) => {
              controllerRef.current.update({ apiKey: e.target.value });
              syncState();
            }}
            style={{ ...styles.input, flex: 1 }}
          />
          <button
            type="button"
            onClick={() => {
              controllerRef.current.toggleApiKeyRevealed();
              syncState();
            }}
            style={styles.buttonSmall}
          >
            {state.apiKeyRevealed ? 'Hide' : 'Show'}
          </button>
        </div>
        {!state.apiKeyRevealed && state.apiKey && (
          <span style={styles.maskedKey}>{maskApiKey(state.apiKey)}</span>
        )}
      </label>
      <label style={styles.label}>
        Model
        <input
          type="text"
          placeholder="gpt-4o"
          value={state.model}
          onChange={(e) => {
            controllerRef.current.update({ model: e.target.value });
            syncState();
          }}
          style={styles.input}
        />
      </label>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button
          type="button"
          onClick={async () => {
            syncState();
            await controllerRef.current.test();
            syncState();
          }}
          style={{
            ...styles.buttonPrimary,
            opacity: state.testStatus === 'testing' ? 0.7 : 1,
          }}
          disabled={state.testStatus === 'testing'}
        >
          {state.testStatus === 'testing' ? '⟳ Testing...' : 'Test Connection'}
        </button>
        <button
          type="button"
          onClick={async () => {
            await controllerRef.current.save();
          }}
          style={styles.buttonPrimary}
        >
          Save
        </button>
      </div>
      {state.testStatus === 'success' && (
        <span style={{ color: '#16a34a', fontSize: 13, marginTop: 4 }}>✓ Connection successful</span>
      )}
      {state.testStatus === 'error' && (
        <span style={{ color: '#dc2626', fontSize: 13, marginTop: 4 }}>✗ {state.errorMessage}</span>
      )}
    </div>
  );
}

function FeatureTogglesUI() {
   const depsRef = useRef(createSectionDeps('feature-toggles', sendMessage));
   const controllerRef = useRef(
     createFeatureTogglesSection(depsRef.current),
   );
   const [toggles, setToggles] = useState<Record<FeatureId, boolean>>(controllerRef.current.getToggles());
   const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
   const [showYellow, setShowYellow] = useState(false);

   useEffect(() => {
     void (async () => {
       const [loadedToggles, status, yellow] = await Promise.all([
         controllerRef.current.load(),
         sendMessage('getSubscriptionStatus'),
         depsRef.current.loadShowYellow(),
       ]);
       setToggles(loadedToggles);
       setSubscriptionStatus(status);
       setShowYellow(yellow);
     })();
   }, []);

   return (
     <div style={styles.fieldGroup}>
       {ALL_FEATURES.map((feature) => {
         const isPremiumFeature = (PREMIUM_FEATURES as readonly string[]).includes(feature.id);
         const isLocked = isPremiumFeature && subscriptionStatus?.tier === 'free';

         return (
           <div key={feature.id}>
             <div style={styles.toggleRow}>
               <span style={{ ...styles.toggleLabel, color: isLocked ? '#9ca3af' : '#374151' }}>
                 {FEATURE_LABELS[feature.id]} {isLocked ? '🔒' : ''}
               </span>
               <button
                 type="button"
                 onClick={async () => {
                   if (isLocked) return;
                   const next = !toggles[feature.id];
                   await controllerRef.current.toggle(feature.id, next);
                   setToggles(controllerRef.current.getToggles());
                 }}
                 disabled={isLocked}
                 style={{
                   ...styles.toggle,
                   backgroundColor: toggles[feature.id] ? '#3b82f6' : '#9ca3af',
                   opacity: isLocked ? 0.5 : 1,
                   cursor: isLocked ? 'not-allowed' : 'pointer',
                 }}
               >
                 <span
                   style={{
                     ...styles.toggleKnob,
                     transform: toggles[feature.id] ? 'translateX(18px)' : 'translateX(2px)',
                   }}
                 />
               </button>
             </div>
             {feature.id === 'intent-labeling' && toggles['intent-labeling'] && (
               <div style={{ paddingLeft: 24, paddingBottom: 8 }}>
                 <div style={styles.toggleRow}>
                   <span style={{ ...styles.toggleLabel, fontSize: 13, color: '#6b7280' }}>
                     Show moderate relevance badges
                   </span>
                   <button
                     type="button"
                     onClick={async () => {
                       const next = !showYellow;
                       await depsRef.current.saveShowYellow(next);
                       setShowYellow(next);
                     }}
                     style={{
                       ...styles.toggle,
                       backgroundColor: showYellow ? '#3b82f6' : '#9ca3af',
                     }}
                   >
                     <span
                       style={{
                         ...styles.toggleKnob,
                         transform: showYellow ? 'translateX(18px)' : 'translateX(2px)',
                       }}
                     />
                   </button>
                 </div>
                 <p style={{ fontSize: 12, color: '#6b7280', margin: '4px 0 0 0' }}>
                   When enabled, links with moderate relevance (yellow badges) are also shown. By default, only high-relevance (green) badges appear.
                 </p>
               </div>
             )}
           </div>
         );
       })}
     </div>
   );
 }

 function DomainFilterUI() {
  const controllerRef = useRef(
    createDomainFilterSection(createSectionDeps('domain-filter', sendMessage)),
  );
  const [domains, setDomains] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [mode, setMode] = useState<'whitelist' | 'blacklist'>('whitelist');

  useEffect(() => {
    void (async () => {
      const currentMode = await controllerRef.current.getMode();
      setMode(currentMode);
      const loaded = await controllerRef.current.load();
      setDomains(loaded);
    })();
  }, []);

  const filtered = filterDomains(domains, search);
  const isBlacklist = mode === 'blacklist';

  return (
    <div style={styles.fieldGroup}>
      <div style={{ display: 'flex', gap: 0, marginBottom: 12 }}>
        {(['whitelist', 'blacklist'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={async () => {
              await controllerRef.current.setMode(m);
              setMode(m);
              setDomains(controllerRef.current.getDomains());
            }}
            style={{
              flex: 1,
              padding: '8px 12px',
              fontSize: 13,
              fontWeight: mode === m ? 600 : 400,
              border: '1px solid #d1d5db',
              borderRadius: m === 'whitelist' ? '6px 0 0 6px' : '0 6px 6px 0',
              backgroundColor: mode === m ? '#111827' : '#fff',
              color: mode === m ? '#fff' : '#374151',
              cursor: 'pointer',
            }}
          >
            {m === 'whitelist' ? 'Whitelist' : 'Blacklist'}
          </button>
        ))}
      </div>
      <p style={{ fontSize: 12, color: '#6b7280', margin: '0 0 8px 0' }}>
        {isBlacklist ? 'Disabled Sites' : 'Enabled Sites'}
      </p>
      <input
        type="text"
        placeholder="Search domains..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={styles.input}
      />
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <input
          type="text"
          placeholder={isBlacklist ? 'Add site to disable...' : 'Add site to enable...'}
          value={newDomain}
          onChange={(e) => setNewDomain(e.target.value)}
          style={{ ...styles.input, flex: 1 }}
        />
        <button
          type="button"
          onClick={async () => {
            if (!isValidDomain(newDomain)) return;
            await controllerRef.current.add(newDomain);
            setDomains(controllerRef.current.getDomains());
            setNewDomain('');
          }}
          style={styles.buttonPrimary}
        >
          Add
        </button>
      </div>
      <div style={{ marginTop: 8 }}>
        {filtered.map((domain) => (
          <div key={domain} style={styles.domainRow}>
            <span style={styles.domainName}>{domain}</span>
            <button
              type="button"
              onClick={async () => {
                await controllerRef.current.remove(domain);
                setDomains(controllerRef.current.getDomains());
              }}
              style={styles.buttonDanger}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function BreathingLightUI() {
  const controllerRef = useRef(
    createColorPickerSection(createSectionDeps('breathing-light', sendMessage)),
  );
  const [color, setColor] = useState(controllerRef.current.getColor());
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    void (async () => {
      const loaded = await controllerRef.current.load();
      setColor(loaded);
    })();
  }, []);

  return (
    <div style={styles.fieldGroup}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <label style={{ ...styles.label, marginBottom: 0 }}>
          Color
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            style={{ marginLeft: 8, cursor: 'pointer' }}
          />
        </label>
        <div
          style={{
            width: 24,
            height: 24,
            borderRadius: '50%',
            backgroundColor: color,
            border: '2px solid #e5e7eb',
          }}
        />
      </div>
      <div style={styles.toggleRow}>
        <span style={styles.toggleLabel}>Enabled</span>
        <button
          type="button"
          onClick={async () => {
            const next = !enabled;
            setEnabled(next);
            await sendMessage('updateSettings', { breathingLightEnabled: next });
          }}
          style={{
            ...styles.toggle,
            backgroundColor: enabled ? '#3b82f6' : '#9ca3af',
          }}
        >
          <span
            style={{
              ...styles.toggleKnob,
              transform: enabled ? 'translateX(18px)' : 'translateX(2px)',
            }}
          />
        </button>
      </div>
      <div
        style={{
          width: '100%',
          height: 48,
          borderRadius: 8,
          border: `3px solid ${color}`,
          marginTop: 12,
          animation: enabled ? 'breathe 3s ease-in-out infinite' : 'none',
          boxShadow: enabled ? `0 0 12px ${color}40` : 'none',
        }}
      />
      <button
        type="button"
        onClick={async () => {
          await controllerRef.current.save(color);
        }}
        style={{ ...styles.buttonPrimary, marginTop: 8 }}
      >
        Save Color
      </button>
      <style>{`@keyframes breathe { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }`}</style>
    </div>
  );
}

function ExtractionPlansUI() {
  const controllerRef = useRef(
    createExtractionPlanSection(createSectionDeps('extraction-plans', sendMessage)),
  );
  const [plans, setPlans] = useState<ExtractionPlanEntry[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    void controllerRef.current.load().then((loaded) => {
      setPlans(loaded);
      const first = loaded[0];
      if (first) {
        setSelected(first.domain);
        setJsonText(JSON.stringify(first.plan, null, 2));
      }
    });
  }, []);

  function selectDomain(domain: string) {
    setSelected(domain);
    const plan = plans.find((p) => p.domain === domain);
    setJsonText(plan ? JSON.stringify(plan.plan, null, 2) : '');
    setValidationError(null);
  }

  return (
    <div style={{ display: 'flex', gap: 12, minHeight: 200 }}>
      <div style={{ width: 180, borderRight: '1px solid #e5e7eb', paddingRight: 12 }}>
        {plans.map((plan) => (
          <button
            key={plan.domain}
            type="button"
            onClick={() => selectDomain(plan.domain)}
            style={{
              ...styles.domainListItem,
              backgroundColor: selected === plan.domain ? '#eff6ff' : 'transparent',
              fontWeight: selected === plan.domain ? 600 : 400,
            }}
          >
            {plan.domain}
          </button>
        ))}
        {plans.length === 0 && (
          <p style={{ fontSize: 13, color: '#9ca3af' }}>No extraction plans</p>
        )}
      </div>
      <div style={{ flex: 1 }}>
        <textarea
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value);
            const result = validatePlanJson(e.target.value);
            setValidationError(result.valid ? null : (result.error ?? 'Invalid JSON'));
          }}
          style={styles.textarea}
          rows={10}
        />
        {validationError && (
          <p style={{ color: '#dc2626', fontSize: 12, margin: '4px 0' }}>{validationError}</p>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button
            type="button"
            onClick={async () => {
              if (!selected || validationError) return;
              const parsed = JSON.parse(jsonText);
              await controllerRef.current.save(selected, parsed);
              setPlans(controllerRef.current.getPlans());
            }}
            style={styles.buttonPrimary}
            disabled={!!validationError || !selected}
          >
            Save
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!selected) return;
              await controllerRef.current.delete(selected);
              const remaining = controllerRef.current.getPlans();
              setPlans(remaining);
              const first = remaining[0];
              if (first) {
                selectDomain(first.domain);
              } else {
                setSelected(null);
                setJsonText('');
              }
            }}
            style={styles.buttonDanger}
            disabled={!selected}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

function TokenUsageUI() {
  const controllerRef = useRef(
    createTokenUsageSection(createSectionDeps('token-usage', sendMessage)),
  );
  const [period, setPeriod] = useState<(typeof PERIOD_OPTIONS)[number]>('today');
  const [entries, setEntries] = useState<TokenUsageEntry[]>([]);

  useEffect(() => {
    void loadPeriod('today');
  }, []);

  async function loadPeriod(p: (typeof PERIOD_OPTIONS)[number]) {
    setPeriod(p);
    const result = await controllerRef.current.load(p);
    setEntries(result.entries);
  }

  const summary = aggregateUsage(entries);

  return (
    <div style={styles.fieldGroup}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        {PERIOD_OPTIONS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => loadPeriod(p)}
            style={{
              ...styles.periodButton,
              backgroundColor: period === p ? '#3b82f6' : '#f3f4f6',
              color: period === p ? '#fff' : '#374151',
            }}
          >
            {p.charAt(0).toUpperCase() + p.slice(1)}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 24, marginBottom: 16 }}>
        <div>
          <span style={styles.statLabel}>Total Input</span>
          <span style={styles.statValue}>{summary.totalInput.toLocaleString()}</span>
        </div>
        <div>
          <span style={styles.statLabel}>Total Output</span>
          <span style={styles.statValue}>{summary.totalOutput.toLocaleString()}</span>
        </div>
      </div>
      {Object.keys(summary.byFeature).length > 0 && (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Feature</th>
              <th style={styles.th}>Input</th>
              <th style={styles.th}>Output</th>
              <th style={styles.th}>Total</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(summary.byFeature).map(([featureId, usage]) => (
              <tr key={featureId}>
                <td style={styles.td}>{featureId}</td>
                <td style={styles.td}>{usage.input.toLocaleString()}</td>
                <td style={styles.td}>{usage.output.toLocaleString()}</td>
                <td style={styles.td}>{(usage.input + usage.output).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {Object.keys(summary.byFeature).length === 0 && (
        <p style={{ fontSize: 13, color: '#9ca3af' }}>No usage data for this period</p>
      )}
    </div>
  );
}

function DeveloperUI() {
  const controllerRef = useRef(
    createDeveloperSection(createSectionDeps('developer', sendMessage)),
  );
  const [debugMode, setDebugMode] = useState(false);

  useEffect(() => {
    void controllerRef.current.load().then(setDebugMode);
  }, []);

  return (
    <div style={styles.fieldGroup}>
      <div style={styles.toggleRow}>
        <span style={styles.toggleLabel}>Debug Mode</span>
        <button
          type="button"
          onClick={async () => {
            const next = !debugMode;
            await controllerRef.current.toggle(next);
            setDebugMode(controllerRef.current.getDebugMode());
          }}
          style={{
            ...styles.toggle,
            backgroundColor: debugMode ? '#3b82f6' : '#9ca3af',
          }}
        >
          <span
            style={{
              ...styles.toggleKnob,
              transform: debugMode ? 'translateX(18px)' : 'translateX(2px)',
            }}
          />
        </button>
      </div>
      <p style={{ fontSize: 12, color: '#6b7280', margin: '8px 0 0 0' }}>
        When enabled, verbose debug logs are written to session storage for post-mortem inspection.
      </p>
      <button
        type="button"
        onClick={async () => {
          await controllerRef.current.openDebugPanel();
        }}
        style={{ ...styles.buttonPrimary, marginTop: 12 }}
      >
        Open Debug Panel
      </button>
    </div>
  );
}

const ALL_STORES = ['signals', 'history', 'pageSummaries', 'temporalPatterns', 'feedback', 'embeddings'] as const;

function DataManagementUI() {
  const depsRef = useRef(createSectionDeps('data-management', sendMessage));
  const [stats, setStats] = useState<{ counts: Record<string, number>; usageMB: number; quotaMB: number; quotaPercent: number; lastCleanupAt: number }>({ counts: {}, usageMB: 0, quotaMB: 0, quotaPercent: 0, lastCleanupAt: 0 });
  const [syncStatus, setSyncStatus] = useState<{ state: string; lastSyncAt: number | null; lastError: string | null; pendingChanges: number } | null>(null);
  const [subscriptionTier, setSubscriptionTier] = useState<string>('free');
  const [importFile, setImportFile] = useState<string | null>(null);
  const [importMeta, setImportMeta] = useState<Record<string, number> | null>(null);
  const [importStores, setImportStores] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(ALL_STORES.map((s) => [s, true])),
  );
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [includeCloud, setIncludeCloud] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void (async () => {
      const [storageStats, sync, sub] = await Promise.all([
        depsRef.current.getStorageStats(),
        depsRef.current.getSyncStatus(),
        sendMessage('getSubscriptionStatus'),
      ]);
      setStats(storageStats);
      setSyncStatus(sync);
      setSubscriptionTier(sub.tier);
    })();
  }, []);

  const totalRecords = ALL_STORES.reduce((sum, store) => sum + (stats.counts[store] ?? 0), 0);

  return (
    <div style={styles.fieldGroup}>
      <p style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase' as const, letterSpacing: '0.05em', margin: '0 0 8px 0' }}>
        Storage Usage
      </p>
      <div style={{ display: 'flex', gap: 24, marginBottom: 12 }}>
        <div>
          <span style={styles.statLabel}>Total Records</span>
          <span style={styles.statValue}>{totalRecords.toLocaleString()}</span>
        </div>
        {stats.usageMB > 0 && (
          <>
            <div>
              <span style={styles.statLabel}>Usage</span>
              <span style={styles.statValue}>{stats.usageMB} MB</span>
            </div>
            <div>
              <span style={styles.statLabel}>Quota</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: stats.quotaPercent > 70 ? '#dc2626' : '#111827' }}>
                {stats.quotaPercent}%
              </span>
            </div>
          </>
        )}
      </div>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>Store</th>
            <th style={styles.th}>Records</th>
          </tr>
        </thead>
        <tbody>
          {ALL_STORES.map((store) => (
            <tr key={store}>
              <td style={styles.td}>{store}</td>
              <td style={styles.td}>{(stats.counts[store] ?? 0).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {stats.lastCleanupAt > 0 && (
        <p style={{ fontSize: 12, color: '#6b7280', margin: '8px 0 0 0' }}>
          Last cleanup: {new Date(stats.lastCleanupAt).toLocaleString()}
        </p>
      )}
      {totalRecords > 1000 && (
        <p style={{ fontSize: 12, color: '#6b7280', margin: '4px 0 0 0' }}>
          Run cleanup to free space
        </p>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button
          type="button"
          onClick={async () => {
            const json = await depsRef.current.exportData();
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `tiayn-export-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }}
          style={styles.buttonPrimary}
        >
          Export My Data
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          style={styles.buttonSmall}
        >
          Import Data
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              const json = reader.result as string;
              setImportFile(json);
              setImportStatus(null);
              try {
                const parsed = JSON.parse(json);
                if (parsed?._meta?.recordCounts) {
                  setImportMeta(parsed._meta.recordCounts);
                } else {
                  setImportMeta(null);
                }
              } catch {
                setImportMeta(null);
              }
            };
            reader.readAsText(file);
            e.target.value = '';
          }}
        />
      </div>

      {importFile && (
        <div style={{ marginTop: 12, padding: 12, border: '1px solid #d1d5db', borderRadius: 6, backgroundColor: '#fafafa' }}>
          <p style={{ fontSize: 12, fontWeight: 500, color: '#374151', margin: '0 0 8px 0' }}>Select stores to import:</p>
          {ALL_STORES.map((store) => (
            <label key={store} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#374151', marginBottom: 4, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={importStores[store] ?? true}
                onChange={(e) => setImportStores((prev) => ({ ...prev, [store]: e.target.checked }))}
              />
              {store}
              {importMeta?.[store] != null && (
                <span style={{ fontSize: 11, color: '#9ca3af', marginLeft: 4 }}>
                  ({importMeta[store]!.toLocaleString()} records)
                </span>
              )}
            </label>
          ))}
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button
              type="button"
              disabled={importing}
              onClick={async () => {
                setImporting(true);
                setImportStatus('Importing...');
                try {
                  const selectedStores = ALL_STORES.filter((s) => importStores[s]);
                  const result = await depsRef.current.importData(importFile, [...selectedStores]);
                  const skipMsg = result.skipped > 0 ? `, ${result.skipped} skipped` : '';
                  const failMsg = result.failed > 0 ? `, ${result.failed} failed` : '';
                  setImportStatus(`Imported ${result.imported} records${skipMsg}${failMsg}`);
                  setImportFile(null);
                  setImportMeta(null);
                  const refreshed = await depsRef.current.getStorageStats();
                  setStats(refreshed);
                } catch {
                  setImportStatus('Import failed');
                } finally {
                  setImporting(false);
                }
              }}
              style={{ ...styles.buttonPrimary, opacity: importing ? 0.6 : 1, cursor: importing ? 'not-allowed' : 'pointer' }}
            >
              {importing ? 'Importing...' : 'Confirm Import'}
            </button>
            <button
              type="button"
              onClick={() => { setImportFile(null); setImportMeta(null); setImportStatus(null); }}
              style={styles.buttonSmall}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {importStatus && (
        <span style={{ fontSize: 13, color: '#16a34a', marginTop: 4 }}>✓ {importStatus}</span>
      )}

      <div style={{ marginTop: 16, borderTop: '1px solid #f3f4f6', paddingTop: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#374151', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={includeCloud}
              onChange={(e) => setIncludeCloud(e.target.checked)}
            />
            Also delete from cloud
          </label>
        </div>
        <button
          type="button"
          onClick={() => setDeleteConfirmOpen(true)}
          style={styles.buttonDanger}
        >
          Delete All Local Data
        </button>
      </div>

      {deleteConfirmOpen && (
        <div style={{ marginTop: 12, padding: 12, border: '1px solid #dc2626', borderRadius: 6, backgroundColor: '#fef2f2' }}>
          <p style={{ fontSize: 13, fontWeight: 500, color: '#991b1b', margin: '0 0 8px 0' }}>
            This will permanently delete all your browsing data, signals, and embeddings. This cannot be undone.
          </p>
          <label style={{ display: 'flex', flexDirection: 'column' as const, gap: 4, fontSize: 13, color: '#374151', marginBottom: 8 }}>
            Type "DELETE" to confirm:
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              style={styles.input}
            />
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={async () => {
                await depsRef.current.deleteAllData(includeCloud);
                const refreshed = await depsRef.current.getStorageStats();
                setStats(refreshed);
                setDeleteConfirmOpen(false);
                setDeleteConfirmText('');
              }}
              disabled={deleteConfirmText !== 'DELETE'}
              style={{
                ...styles.buttonDanger,
                opacity: deleteConfirmText === 'DELETE' ? 1 : 0.5,
                cursor: deleteConfirmText === 'DELETE' ? 'pointer' : 'not-allowed',
              }}
            >
              Confirm Delete
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmOpen(false);
                setDeleteConfirmText('');
              }}
              style={styles.buttonSmall}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div style={{ marginTop: 16, borderTop: '1px solid #f3f4f6', paddingTop: 12 }}>
        {subscriptionTier === 'free' ? (
          <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
            Cloud sync is available for premium subscribers.
          </p>
        ) : syncStatus ? (
          <>
            <p style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase' as const, letterSpacing: '0.05em', margin: '0 0 8px 0' }}>
              Sync Status
            </p>
            <div style={{ display: 'flex', gap: 24, marginBottom: 8 }}>
              <div>
                <span style={styles.statLabel}>State</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: syncStatus.state === 'synced' ? '#16a34a' : '#f59e0b' }}>
                  {syncStatus.state}
                </span>
              </div>
              <div>
                <span style={styles.statLabel}>Pending</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>
                  {syncStatus.pendingChanges}
                </span>
              </div>
              {syncStatus.lastSyncAt && (
                <div>
                  <span style={styles.statLabel}>Last Sync</span>
                  <span style={{ fontSize: 13, color: '#374151' }}>
                    {new Date(syncStatus.lastSyncAt).toLocaleString()}
                  </span>
                </div>
              )}
            </div>
            {syncStatus.lastError && (
              <p style={{ fontSize: 12, color: '#dc2626', margin: '0 0 8px 0' }}>{syncStatus.lastError}</p>
            )}
            <button
              type="button"
              onClick={async () => {
                await depsRef.current.triggerSync();
                const updated = await depsRef.current.getSyncStatus();
                setSyncStatus(updated);
              }}
              style={styles.buttonPrimary}
            >
              Sync Now
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

const SECTION_COMPONENTS: Record<SectionId, () => React.JSX.Element> = {
  subscription: SubscriptionSectionUI,
  'llm-config': LlmConfigUI,
  'feature-toggles': FeatureTogglesUI,
  'domain-filter': DomainFilterUI,
  'breathing-light': BreathingLightUI,
  'extraction-plans': ExtractionPlansUI,
  'token-usage': TokenUsageUI,
  'data-management': DataManagementUI,
  developer: DeveloperUI,
};

export default function App() {
  return (
    <div style={styles.page}>
      <h1 style={styles.pageTitle}>Settings</h1>
      {SECTION_DEFINITIONS.map((section) => {
        const Component = SECTION_COMPONENTS[section.id];
        return (
          <CollapsibleSection key={section.id} title={section.title}>
            <Component />
          </CollapsibleSection>
        );
      })}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    maxWidth: 640,
    margin: '0 auto',
    padding: 24,
    backgroundColor: '#f9fafb',
    minHeight: '100vh',
    fontFamily: '"JetBrains Mono", "Fira Code", "Source Code Pro", monospace',
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: 700,
    textAlign: 'center',
    margin: '0 0 24px 0',
    color: '#111827',
    letterSpacing: '-0.02em',
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 8,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.06)',
    marginBottom: 12,
    overflow: 'hidden',
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    padding: '14px 20px',
    border: 'none',
    backgroundColor: 'transparent',
    cursor: 'pointer',
    textAlign: 'left',
  },
  sectionTitle: {
    margin: 0,
    fontSize: 16,
    fontWeight: 600,
    color: '#111827',
  },
  chevron: {
    fontSize: 12,
    color: '#6b7280',
    transition: 'transform 0.15s',
  },
  sectionBody: {
    padding: '0 20px 16px',
  },
  fieldGroup: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 0,
  },
  label: {
    display: 'flex',
    flexDirection: 'column' as const,
    fontSize: 13,
    fontWeight: 500,
    color: '#374151',
    marginBottom: 10,
    gap: 4,
  },
  input: {
    padding: '8px 10px',
    fontSize: 13,
    border: '1px solid #d1d5db',
    borderRadius: 6,
    outline: 'none',
    backgroundColor: '#fff',
    color: '#111827',
    fontFamily: 'inherit',
  },
  maskedKey: {
    fontSize: 11,
    color: '#9ca3af',
    fontFamily: '"JetBrains Mono", monospace',
  },
  buttonPrimary: {
    padding: '8px 16px',
    fontSize: 13,
    fontWeight: 500,
    border: 'none',
    borderRadius: 6,
    backgroundColor: '#3b82f6',
    color: '#fff',
    cursor: 'pointer',
  },
  buttonSmall: {
    padding: '6px 12px',
    fontSize: 12,
    fontWeight: 500,
    border: '1px solid #d1d5db',
    borderRadius: 6,
    backgroundColor: '#f9fafb',
    color: '#374151',
    cursor: 'pointer',
  },
  buttonDanger: {
    padding: '4px 10px',
    fontSize: 12,
    fontWeight: 500,
    border: 'none',
    borderRadius: 4,
    backgroundColor: '#ef4444',
    color: '#fff',
    cursor: 'pointer',
  },
  toggleRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 0',
    borderBottom: '1px solid #f3f4f6',
  },
  toggleLabel: {
    fontSize: 13,
    color: '#374151',
  },
  toggle: {
    position: 'relative' as const,
    width: 40,
    height: 22,
    borderRadius: 11,
    border: 'none',
    cursor: 'pointer',
    padding: 0,
    transition: 'background-color 0.2s',
  },
  toggleKnob: {
    display: 'block',
    width: 18,
    height: 18,
    borderRadius: '50%',
    backgroundColor: '#fff',
    boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
    transition: 'transform 0.2s',
    position: 'absolute' as const,
    top: 2,
  },
  domainRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 0',
    borderBottom: '1px solid #f3f4f6',
  },
  domainName: {
    fontSize: 13,
    color: '#111827',
    fontFamily: '"JetBrains Mono", monospace',
  },
  domainListItem: {
    display: 'block',
    width: '100%',
    padding: '6px 8px',
    fontSize: 12,
    border: 'none',
    borderRadius: 4,
    cursor: 'pointer',
    textAlign: 'left' as const,
    fontFamily: '"JetBrains Mono", monospace',
    marginBottom: 2,
  },
  textarea: {
    width: '100%',
    padding: '8px 10px',
    fontSize: 12,
    border: '1px solid #d1d5db',
    borderRadius: 6,
    fontFamily: '"JetBrains Mono", monospace',
    resize: 'vertical' as const,
    backgroundColor: '#fafafa',
    color: '#111827',
    boxSizing: 'border-box' as const,
  },
  periodButton: {
    padding: '6px 14px',
    fontSize: 12,
    fontWeight: 500,
    border: 'none',
    borderRadius: 6,
    cursor: 'pointer',
  },
  statLabel: {
    display: 'block',
    fontSize: 11,
    color: '#9ca3af',
    fontWeight: 500,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
    marginBottom: 2,
  },
  statValue: {
    display: 'block',
    fontSize: 22,
    fontWeight: 700,
    color: '#111827',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: 13,
  },
  th: {
    textAlign: 'left' as const,
    padding: '6px 8px',
    borderBottom: '2px solid #e5e7eb',
    fontSize: 11,
    fontWeight: 600,
    color: '#6b7280',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
  },
  td: {
    padding: '6px 8px',
    borderBottom: '1px solid #f3f4f6',
    color: '#374151',
  },
};
