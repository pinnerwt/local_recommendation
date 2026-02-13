import type { LlmConfigDeps } from './components/LlmConfigSection.ts';
import type { FeatureId, FeatureTogglesDeps } from './components/FeatureTogglesSection.ts';
import type { WhitelistDeps } from './components/DomainWhitelistSection.ts';
import type { ColorPickerDeps } from './components/ColorPickerSection.ts';
import type { ExtractionPlanDeps } from './components/ExtractionPlanSection.ts';
import type { TokenUsageDeps } from './components/TokenUsageSection.ts';
import type { ProtocolMap } from '../../infra/messaging/contracts.ts';

export type SectionId =
  | 'llm-config'
  | 'feature-toggles'
  | 'domain-whitelist'
  | 'breathing-light'
  | 'extraction-plans'
  | 'token-usage';

export const SECTION_DEFINITIONS: Array<{ id: SectionId; title: string }> = [
  { id: 'llm-config', title: 'LLM Configuration' },
  { id: 'feature-toggles', title: 'Feature Toggles' },
  { id: 'domain-whitelist', title: 'Domain Whitelist' },
  { id: 'breathing-light', title: 'Breathing Light' },
  { id: 'extraction-plans', title: 'Extraction Plans' },
  { id: 'token-usage', title: 'Token Usage' },
];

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

export const PERIOD_OPTIONS = ['today', 'week', 'month', 'all'] as const;

type SendMessageFn = <K extends keyof ProtocolMap>(
  type: K,
  ...args: Parameters<ProtocolMap[K]> extends [] ? [] : [Parameters<ProtocolMap[K]>[0]]
) => Promise<ReturnType<ProtocolMap[K]>>;

export type SectionDepsMap = {
  'llm-config': LlmConfigDeps;
  'feature-toggles': FeatureTogglesDeps;
  'domain-whitelist': WhitelistDeps;
  'breathing-light': ColorPickerDeps;
  'extraction-plans': ExtractionPlanDeps;
  'token-usage': TokenUsageDeps;
};

export function createSectionDeps<K extends SectionId>(sectionId: K, send: SendMessageFn): SectionDepsMap[K];
export function createSectionDeps(sectionId: SectionId, send: SendMessageFn): SectionDepsMap[SectionId] {
  switch (sectionId) {
    case 'llm-config':
      return {
        loadConfig: async () => {
          const s = await send('getSettings');
          return s.llm;
        },
        saveConfig: async (config: { url: string; apiKey: string; model: string }) => {
          await send('updateSettings', { llm: config });
        },
        testConnection: async (_config: { url: string; apiKey: string; model: string }) => {
          try {
            await send('requestCompletion', {
              messages: [{ role: 'user', content: 'test' }],
              featureId: 'system',
              maxTokens: 1,
            });
            return true;
          } catch {
            return false;
          }
        },
      };
    case 'feature-toggles':
      return {
        loadToggles: async () => send('getFeatureToggles'),
        saveToggle: async (id: FeatureId, enabled: boolean) => {
          await send('toggleFeature', { featureId: id, enabled });
        },
      };
    case 'domain-whitelist':
      return {
        loadDomains: async () => send('getWhitelistedDomains'),
        addDomain: async (domain: string) => send('toggleDomain', { domain }),
        removeDomain: async (domain: string) => {
          await send('toggleDomain', { domain });
        },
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
            } catch {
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
  }
}
