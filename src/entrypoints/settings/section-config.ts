import { createLogger } from '../../infra/logging/logger.ts';
import type { LlmConfigDeps } from './components/LlmConfigSection.ts';
import type { FeatureId, FeatureTogglesDeps } from './components/FeatureTogglesSection.ts';
import type { DomainFilterDeps } from './components/DomainFilterSection.ts';
import type { ColorPickerDeps } from './components/ColorPickerSection.ts';
import type { ExtractionPlanDeps } from './components/ExtractionPlanSection.ts';
import type { TokenUsageDeps } from './components/TokenUsageSection.ts';
import type { DeveloperDeps } from './components/DeveloperSection.ts';
import type { ProtocolMap } from '../../infra/messaging/contracts.ts';
import type { SubscriptionStatus } from '../../infra/subscription/types.ts';
import { getDebugMode, setDebugMode } from '../../infra/storage/state-store.ts';

const log = createLogger('settings:section');

export type SectionId =
  | 'subscription'
  | 'llm-config'
  | 'feature-toggles'
  | 'intent-labeling'
  | 'domain-filter'
  | 'breathing-light'
  | 'extraction-plans'
  | 'token-usage'
  | 'data-management'
  | 'developer';

export const SECTION_DEFINITIONS: Array<{ id: SectionId; title: string }> = [
  { id: 'subscription', title: 'Subscription' },
  { id: 'llm-config', title: 'LLM Configuration' },
  { id: 'feature-toggles', title: 'Feature Toggles' },
  { id: 'intent-labeling', title: 'Intent Labeling' },
  { id: 'domain-filter', title: 'Domain Filter' },
  { id: 'breathing-light', title: 'Breathing Light' },
  { id: 'extraction-plans', title: 'Extraction Plans' },
  { id: 'token-usage', title: 'Token Usage' },
  { id: 'data-management', title: 'Data Management' },
  { id: 'developer', title: 'Developer' },
];

export interface SubscriptionDeps {
  getSubscriptionStatus: () => Promise<SubscriptionStatus>;
  getCheckoutUrl: (plan: 'monthly' | 'annual', email: string) => Promise<{ checkoutUrl: string }>;
  getBillingPortalUrl: () => Promise<{ portalUrl: string }>;
  openBackgroundTab: (url: string) => Promise<void>;
}

export const FEATURE_LABELS: Record<FeatureId, string> = {
  'predictive-preload': 'Predictive Preload',
  'web-summaries': 'Web Summaries',
  'auto-interactions': 'Auto Interactions',
  'content-filter': 'Content Filter',
  'discovery-feed': 'Discovery Feed',
  'temporal-routines': 'Temporal Routines',
  'intent-labeling': 'Intent Labeling',
  'browser-agent': 'Browser Agent',
};

export interface IntentLabelingDeps {
  loadShowYellow: () => Promise<boolean>;
  saveShowYellow: (enabled: boolean) => Promise<void>;
}

export interface DataManagementDeps {
  getStorageStats: () => Promise<{ counts: Record<string, number>; usageMB: number; quotaMB: number; quotaPercent: number; lastCleanupAt: number }>;
  exportData: () => Promise<string>;
  importData: (json: string, stores: string[]) => Promise<{ imported: number; skipped: number; failed: number }>;
  deleteAllData: (includeCloud: boolean) => Promise<{ deleted: boolean }>;
  getSyncStatus: () => Promise<{ state: string; lastSyncAt: number | null; lastError: string | null; pendingChanges: number }>;
  triggerSync: () => Promise<void>;
}

export const PERIOD_OPTIONS = ['today', 'week', 'month', 'all'] as const;

type SendMessageFn = <K extends keyof ProtocolMap>(
  type: K,
  ...args: Parameters<ProtocolMap[K]> extends [] ? [] : [Parameters<ProtocolMap[K]>[0]]
) => Promise<ReturnType<ProtocolMap[K]>>;

export type SectionDepsMap = {
  subscription: SubscriptionDeps;
  'llm-config': LlmConfigDeps;
  'feature-toggles': FeatureTogglesDeps;
  'intent-labeling': IntentLabelingDeps;
  'domain-filter': DomainFilterDeps;
  'breathing-light': ColorPickerDeps;
  'extraction-plans': ExtractionPlanDeps;
  'token-usage': TokenUsageDeps;
  'data-management': DataManagementDeps;
  developer: DeveloperDeps;
};

export function createSectionDeps<K extends SectionId>(sectionId: K, send: SendMessageFn): SectionDepsMap[K];
export function createSectionDeps(sectionId: SectionId, send: SendMessageFn): SectionDepsMap[SectionId] {
  switch (sectionId) {
    case 'subscription':
      return {
        getSubscriptionStatus: async () => send('getSubscriptionStatus'),
        getCheckoutUrl: async (plan: 'monthly' | 'annual', email: string) =>
          send('getCheckoutUrl', { plan, email }),
        getBillingPortalUrl: async () => send('getBillingPortalUrl'),
        openBackgroundTab: async (url: string) => send('openBackgroundTab', { url }),
      };
    case 'llm-config':
      return {
        loadConfig: async () => {
          const s = await send('getSettings');
          return s.llm;
        },
        saveConfig: async (config: { url: string; apiKey: string; model: string }) => {
          await send('updateSettings', { llm: config });
        },
        testConnection: async (config: { url: string; apiKey: string; model: string }) => {
          await send('updateSettings', { llm: config });
          await send('requestCompletion', {
            messages: [{ role: 'user', content: 'test' }],
            featureId: 'system',
            maxTokens: 1,
          });
          return true;
        },
      };
    case 'feature-toggles':
      return {
        loadToggles: async () => send('getFeatureToggles'),
        saveToggle: async (id: FeatureId, enabled: boolean) => {
          await send('toggleFeature', { featureId: id, enabled });
        },
      };
    case 'intent-labeling':
      return {
        loadShowYellow: async () => {
          const s = await send('getSettings');
          return s.showYellowBadges;
        },
        saveShowYellow: async (enabled: boolean) => {
          await send('updateSettings', { showYellowBadges: enabled });
        },
      };
    case 'domain-filter':
      return {
        loadDomains: async () => send('getWhitelistedDomains'),
        addDomain: async (domain: string) => send('toggleDomain', { domain }),
        removeDomain: async (domain: string) => {
          await send('toggleDomain', { domain });
        },
        getMode: async () => send('getFilterMode'),
        setMode: async (mode: 'whitelist' | 'blacklist') => send('setFilterMode', { mode }),
      };
    case 'breathing-light':
      return {
        loadColor: async () => {
          const s = await send('getSettings');
          return s.breathingLightColor;
        },
        saveColor: async (color: string) => {
          await send('updateSettings', { breathingLightColor: color });
        },
      };
    case 'extraction-plans':
      return {
        loadPlans: async () => {
          const domains = await send('getWhitelistedDomains');
          const plans: Array<{ domain: string; plan: object; createdAt: number }> = [];
          for (const domain of domains) {
             try {
               const plan = await send('getExtractionPlan', { domain });
               if (plan) {
                 plans.push({ domain, plan: plan as object, createdAt: 0 });
               }
             } catch (e) {
               log.error('extraction plan loading failed', e);
               continue;
             }
          }
          return plans;
        },
        savePlan: async (domain: string, plan: object) => {
          await send('generateExtractionPlan', { domain, html: JSON.stringify(plan) });
        },
        deletePlan: async (_domain: string) => {},
      };
    case 'token-usage':
      return {
        getUsage: async (period: 'today' | 'week' | 'month' | 'all') => {
          const raw = await send('getTokenUsage', { period });
          return raw.map((entry) => ({
            featureId: entry.featureId,
            inputTokens: entry.inputTokens,
            outputTokens: entry.outputTokens,
          }));
        },
      };
    case 'data-management':
      return {
        getStorageStats: async () => send('getStorageStats'),
        exportData: async () => send('exportData'),
        importData: async (json: string, stores: string[]) => send('importData', { json, stores }),
        deleteAllData: async (includeCloud: boolean) => send('deleteAllData', { includeCloud }),
        getSyncStatus: async () => send('getSyncStatus'),
        triggerSync: async () => send('triggerSync'),
      };
    case 'developer':
      return {
        getDebugMode,
        setDebugMode,
        openDebugPanel: async () => { await send('openDebugPanel'); },
      };
  }
}
