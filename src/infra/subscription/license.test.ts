import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import type { FeatureToggles } from '../messaging/contracts.ts';
import {
  isFeatureUnlocked,
  isLicenseCacheValid,
  shouldRefreshLicense,
  mergeTogglesWithEntitlements,
} from './license.ts';
import type { SubscriptionStatus, SubscriptionTier } from './types.ts';

function makeStatus(tier: SubscriptionTier): SubscriptionStatus {
  return {
    tier,
    trial: tier === 'trial',
    expiresAt: '',
    featuresEnabled: [],
    lastValidated: 0,
    cachedAt: 0,
  };
}

const ALL_TOGGLES_ON: FeatureToggles = {
  'predictive-preload': true,
  'web-summaries': true,
  'auto-interactions': true,
  'content-filter': true,
  'discovery-feed': true,
  'temporal-routines': true,
  'intent-labeling': true,
  'browser-agent': true,
};

describe('isFeatureUnlocked', () => {
  it('unlocks only free features on free tier', () => {
    const status = makeStatus('free');

    expect(isFeatureUnlocked('predictive-preload', status)).toBe(true);
    expect(isFeatureUnlocked('intent-labeling', status)).toBe(true);
    expect(isFeatureUnlocked('content-filter', status)).toBe(true);
    expect(isFeatureUnlocked('auto-interactions', status)).toBe(true);

    expect(isFeatureUnlocked('discovery-feed', status)).toBe(false);
    expect(isFeatureUnlocked('web-summaries', status)).toBe(false);
    expect(isFeatureUnlocked('browser-agent', status)).toBe(false);
    expect(isFeatureUnlocked('temporal-routines', status)).toBe(false);
  });

  it('unlocks all features on premium tier', () => {
    const status = makeStatus('premium');
    const features = Object.keys(ALL_TOGGLES_ON);

    features.forEach((featureId) => {
      expect(isFeatureUnlocked(featureId, status)).toBe(true);
    });
  });

  it('unlocks all features on trial tier', () => {
    const status = makeStatus('trial');
    const features = Object.keys(ALL_TOGGLES_ON);

    features.forEach((featureId) => {
      expect(isFeatureUnlocked(featureId, status)).toBe(true);
    });
  });
});

describe('isLicenseCacheValid', () => {
  it('returns true when cached 71 hours ago', () => {
    const now = Date.now();
    const status = {
      ...makeStatus('free'),
      cachedAt: now - 71 * 60 * 60 * 1000,
    };

    expect(isLicenseCacheValid(status, now)).toBe(true);
  });

  it('returns false when cached 73 hours ago', () => {
    const now = Date.now();
    const status = {
      ...makeStatus('free'),
      cachedAt: now - 73 * 60 * 60 * 1000,
    };

    expect(isLicenseCacheValid(status, now)).toBe(false);
  });

  it('returns false when cachedAt is zero', () => {
    const now = Date.now();
    const status = {
      ...makeStatus('free'),
      cachedAt: 0,
    };

    expect(isLicenseCacheValid(status, now)).toBe(false);
  });
});

describe('shouldRefreshLicense', () => {
  it('returns false when last validated 11 hours ago', () => {
    const now = Date.now();
    const status = {
      ...makeStatus('free'),
      lastValidated: now - 11 * 60 * 60 * 1000,
    };

    expect(shouldRefreshLicense(status, now)).toBe(false);
  });

  it('returns true when last validated 13 hours ago', () => {
    const now = Date.now();
    const status = {
      ...makeStatus('free'),
      lastValidated: now - 13 * 60 * 60 * 1000,
    };

    expect(shouldRefreshLicense(status, now)).toBe(true);
  });

  it('returns true when lastValidated is zero', () => {
    const now = Date.now();
    const status = {
      ...makeStatus('free'),
      lastValidated: 0,
    };

    expect(shouldRefreshLicense(status, now)).toBe(true);
  });
});

describe('mergeTogglesWithEntitlements', () => {
  it('returns all true for premium tier when all toggles are on', () => {
    const result = mergeTogglesWithEntitlements(ALL_TOGGLES_ON, makeStatus('premium'));

    Object.values(result).forEach((enabled) => {
      expect(enabled).toBe(true);
    });
  });

  it('preserves user-disabled free feature for premium tier', () => {
    const toggles: FeatureToggles = {
      ...ALL_TOGGLES_ON,
      'predictive-preload': false,
    };

    const result = mergeTogglesWithEntitlements(toggles, makeStatus('premium'));

    expect(result['predictive-preload']).toBe(false);
    expect(result['intent-labeling']).toBe(true);
    expect(result['content-filter']).toBe(true);
    expect(result['auto-interactions']).toBe(true);
    expect(result['discovery-feed']).toBe(true);
    expect(result['web-summaries']).toBe(true);
    expect(result['browser-agent']).toBe(true);
    expect(result['temporal-routines']).toBe(true);
  });

  it('locks premium features for free tier when all toggles are on', () => {
    const result = mergeTogglesWithEntitlements(ALL_TOGGLES_ON, makeStatus('free'));

    expect(result['predictive-preload']).toBe(true);
    expect(result['intent-labeling']).toBe(true);
    expect(result['content-filter']).toBe(true);
    expect(result['auto-interactions']).toBe(true);

    expect(result['discovery-feed']).toBe(false);
    expect(result['web-summaries']).toBe(false);
    expect(result['browser-agent']).toBe(false);
    expect(result['temporal-routines']).toBe(false);
  });

  it('preserves user-disabled free feature and locks premium features for free tier', () => {
    const toggles: FeatureToggles = {
      ...ALL_TOGGLES_ON,
      'content-filter': false,
    };

    const result = mergeTogglesWithEntitlements(toggles, makeStatus('free'));

    expect(result['content-filter']).toBe(false);
    expect(result['predictive-preload']).toBe(true);
    expect(result['intent-labeling']).toBe(true);
    expect(result['auto-interactions']).toBe(true);
    expect(result['discovery-feed']).toBe(false);
    expect(result['web-summaries']).toBe(false);
    expect(result['browser-agent']).toBe(false);
    expect(result['temporal-routines']).toBe(false);
  });

  it('treats trial tier the same as premium for entitlements', () => {
    const result = mergeTogglesWithEntitlements(ALL_TOGGLES_ON, makeStatus('trial'));

    Object.values(result).forEach((enabled) => {
      expect(enabled).toBe(true);
    });
  });
});
