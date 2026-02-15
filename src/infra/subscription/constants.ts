export const FREE_FEATURES = [
  'predictive-preload',
  'intent-labeling',
  'content-filter',
  'auto-interactions',
] as const;

export const PREMIUM_FEATURES = [
  'discovery-feed',
  'web-summaries',
  'browser-agent',
  'temporal-routines',
] as const;

export const ALL_FEATURES = [...FREE_FEATURES, ...PREMIUM_FEATURES] as const;

export const LICENSE_CACHE_TTL = 72 * 60 * 60 * 1000;
export const LICENSE_REFRESH_INTERVAL = 12 * 60 * 60 * 1000;
