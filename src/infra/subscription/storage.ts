import { storage } from 'wxt/utils/storage';
import type { SubscriptionStatus } from './types.ts';

export const DEFAULT_SUBSCRIPTION_STATUS: SubscriptionStatus = {
  tier: 'free',
  trial: false,
  expiresAt: '',
  featuresEnabled: [
    'predictive-preload',
    'intent-labeling',
    'content-filter',
    'auto-interactions',
  ],
  lastValidated: 0,
  cachedAt: 0,
};

export const licenseToken = storage.defineItem<string>('local:licenseToken', {
  fallback: '',
});

export const subscriptionStatus = storage.defineItem<SubscriptionStatus>(
  'local:subscriptionStatus',
  { fallback: DEFAULT_SUBSCRIPTION_STATUS },
);

export const trialActivatedAt = storage.defineItem<number | null>(
  'local:trialActivatedAt',
  { fallback: null },
);
