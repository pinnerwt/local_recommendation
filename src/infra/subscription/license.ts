import {
  FREE_FEATURES,
  PREMIUM_FEATURES,
  LICENSE_CACHE_TTL,
  LICENSE_REFRESH_INTERVAL,
} from './constants.ts';
import type { SubscriptionStatus } from './types.ts';
import type { FeatureToggles } from '../messaging/contracts.ts';

export function isFeatureUnlocked(featureId: string, status: SubscriptionStatus): boolean {
  if (FREE_FEATURES.includes(featureId as (typeof FREE_FEATURES)[number])) {
    return true;
  }

  if (PREMIUM_FEATURES.includes(featureId as (typeof PREMIUM_FEATURES)[number])) {
    return status.tier === 'premium' || status.tier === 'trial';
  }

  return false;
}

export function isLicenseCacheValid(status: SubscriptionStatus, now: number = Date.now()): boolean {
  if (status.cachedAt === 0) {
    return false;
  }

  return now - status.cachedAt <= LICENSE_CACHE_TTL;
}

export function shouldRefreshLicense(status: SubscriptionStatus, now: number = Date.now()): boolean {
  if (status.lastValidated === 0) {
    return true;
  }

  return now - status.lastValidated > LICENSE_REFRESH_INTERVAL;
}

export function mergeTogglesWithEntitlements(
  userToggles: FeatureToggles,
  status: SubscriptionStatus,
): FeatureToggles {
  return {
    'predictive-preload': isFeatureUnlocked('predictive-preload', status)
      ? userToggles['predictive-preload']
      : false,
    'web-summaries': isFeatureUnlocked('web-summaries', status)
      ? userToggles['web-summaries']
      : false,
    'auto-interactions': isFeatureUnlocked('auto-interactions', status)
      ? userToggles['auto-interactions']
      : false,
    'content-filter': isFeatureUnlocked('content-filter', status)
      ? userToggles['content-filter']
      : false,
    'discovery-feed': isFeatureUnlocked('discovery-feed', status)
      ? userToggles['discovery-feed']
      : false,
    'temporal-routines': isFeatureUnlocked('temporal-routines', status)
      ? userToggles['temporal-routines']
      : false,
    'intent-labeling': isFeatureUnlocked('intent-labeling', status)
      ? userToggles['intent-labeling']
      : false,
    'browser-agent': isFeatureUnlocked('browser-agent', status)
      ? userToggles['browser-agent']
      : false,
  };
}
