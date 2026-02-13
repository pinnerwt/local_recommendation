import { storage } from 'wxt/utils/storage';
import type { Settings, FeatureToggles, LlmConfig } from '../messaging/contracts.ts';

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  url: '',
  apiKey: '',
  model: '',
};

export const DEFAULT_FEATURE_TOGGLES: FeatureToggles = {
  'predictive-preload': true,
  'web-summaries': true,
  'auto-interactions': true,
  'content-filter': true,
  'discovery-feed': true,
  'temporal-routines': true,
  'intent-labeling': true,
  'browser-agent': true,
};

export const llmConfig = storage.defineItem<LlmConfig>('local:llmConfig', {
  fallback: DEFAULT_LLM_CONFIG,
});

export const domainWhitelist = storage.defineItem<string[]>(
  'local:domainWhitelist',
  { fallback: [] },
);

export const featureToggles = storage.defineItem<FeatureToggles>(
  'local:featureToggles',
  { fallback: DEFAULT_FEATURE_TOGGLES },
);

export const breathingLightColor = storage.defineItem<string>(
  'local:breathingLightColor',
  { fallback: '#3b82f6' },
);

export const breathingLightEnabled = storage.defineItem<boolean>(
  'local:breathingLightEnabled',
  { fallback: true },
);

export const muteUntil = storage.defineItem<Record<string, number>>(
  'session:muteUntil',
  { fallback: {} },
);
