import '../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  getSubscriptionStatus,
  setSubscriptionStatus,
  getLicenseToken,
  setLicenseToken,
  getBackendUrl,
} from '../infra/storage/state-store.ts';
import { isLicenseCacheValid } from '../infra/subscription/license.ts';
import { DEFAULT_SUBSCRIPTION_STATUS } from '../infra/subscription/storage.ts';
import type { SubscriptionStatus } from '../infra/subscription/types.ts';
import { generateFingerprint } from '../infra/subscription/fingerprint.ts';

describe('subscription integration', () => {
  beforeEach(async () => {
    await setSubscriptionStatus(DEFAULT_SUBSCRIPTION_STATUS);
    await setLicenseToken('');
  });

  describe('cache behavior', () => {
    it('returns cached status when within 72h TTL', async () => {
      const now = Date.now();
      const cachedStatus: SubscriptionStatus = {
        tier: 'premium',
        trial: false,
        expiresAt: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
        featuresEnabled: [
          'predictive-preload',
          'web-summaries',
          'auto-interactions',
          'content-filter',
          'discovery-feed',
          'temporal-routines',
          'intent-labeling',
          'browser-agent',
        ],
        lastValidated: now - 1 * 60 * 60 * 1000, // 1 hour ago
        cachedAt: now - 1 * 60 * 60 * 1000,
      };
      await setSubscriptionStatus(cachedStatus);

      const retrieved = await getSubscriptionStatus();
      expect(isLicenseCacheValid(retrieved, now)).toBe(true);
      expect(retrieved.tier).toBe('premium');
      expect(retrieved.featuresEnabled).toHaveLength(8);
    });

    it('marks cache as invalid beyond 72h', async () => {
      const now = Date.now();
      const staleStatus: SubscriptionStatus = {
        tier: 'premium',
        trial: false,
        expiresAt: '',
        featuresEnabled: [],
        lastValidated: now - 73 * 60 * 60 * 1000,
        cachedAt: now - 73 * 60 * 60 * 1000,
      };
      await setSubscriptionStatus(staleStatus);

      const retrieved = await getSubscriptionStatus();
      expect(isLicenseCacheValid(retrieved, now)).toBe(false);
    });

    it('default status has free tier with 4 features', () => {
      expect(DEFAULT_SUBSCRIPTION_STATUS.tier).toBe('free');
      expect(DEFAULT_SUBSCRIPTION_STATUS.trial).toBe(false);
      expect(DEFAULT_SUBSCRIPTION_STATUS.featuresEnabled).toHaveLength(4);
      expect(DEFAULT_SUBSCRIPTION_STATUS.featuresEnabled).toContain('predictive-preload');
      expect(DEFAULT_SUBSCRIPTION_STATUS.featuresEnabled).toContain('intent-labeling');
      expect(DEFAULT_SUBSCRIPTION_STATUS.featuresEnabled).toContain('content-filter');
      expect(DEFAULT_SUBSCRIPTION_STATUS.featuresEnabled).toContain('auto-interactions');
    });
  });

  describe('fingerprint generation', () => {
    it('generates a deterministic SHA-256 hex string', async () => {
      const fp1 = await generateFingerprint();
      const fp2 = await generateFingerprint();
      expect(fp1).toBe(fp2);
      expect(fp1).toHaveLength(64); // SHA-256 hex
      expect(fp1).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('license token storage', () => {
    it('persists and retrieves license token', async () => {
      await setLicenseToken('jwt-test-token-abc');
      const token = await getLicenseToken();
      expect(token).toBe('jwt-test-token-abc');
    });

    it('defaults to empty string', async () => {
      const token = await getLicenseToken();
      expect(token).toBe('');
    });
  });

  describe('backend URL storage', () => {
    it('returns default backend URL', async () => {
      const url = await getBackendUrl();
      expect(url).toBe('https://api.thisisallyouneed.app');
    });
  });

  describe('subscription status transitions', () => {
    it('can transition from free to trial', async () => {
      const now = Date.now();
      const trialStatus: SubscriptionStatus = {
        tier: 'trial',
        trial: true,
        expiresAt: new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString(),
        featuresEnabled: [
          'predictive-preload',
          'web-summaries',
          'auto-interactions',
          'content-filter',
          'discovery-feed',
          'temporal-routines',
          'intent-labeling',
          'browser-agent',
        ],
        lastValidated: now,
        cachedAt: now,
      };
      await setSubscriptionStatus(trialStatus);

      const retrieved = await getSubscriptionStatus();
      expect(retrieved.tier).toBe('trial');
      expect(retrieved.trial).toBe(true);
      expect(retrieved.featuresEnabled).toHaveLength(8);
    });

    it('can transition from trial to free (expired)', async () => {
      const now = Date.now();
      const freeStatus: SubscriptionStatus = {
        tier: 'free',
        trial: false,
        expiresAt: '',
        featuresEnabled: [
          'predictive-preload',
          'intent-labeling',
          'content-filter',
          'auto-interactions',
        ],
        lastValidated: now,
        cachedAt: now,
      };
      await setSubscriptionStatus(freeStatus);

      const retrieved = await getSubscriptionStatus();
      expect(retrieved.tier).toBe('free');
      expect(retrieved.trial).toBe(false);
      expect(retrieved.featuresEnabled).toHaveLength(4);
    });
  });
});
