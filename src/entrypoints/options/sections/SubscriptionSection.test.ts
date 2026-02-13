import '../../../test-utils/setup.ts';
import { describe, it, expect, mock } from 'bun:test';
import {
  createSubscriptionSection,
  type SubscriptionSectionDeps,
} from './SubscriptionSection.tsx';
import type { SubscriptionStatus } from '../../../infra/subscription/types.ts';

function createStatus(overrides: Partial<SubscriptionStatus>): SubscriptionStatus {
  return {
    tier: 'free',
    trial: false,
    expiresAt: '2026-02-20T00:00:00.000Z',
    featuresEnabled: [],
    lastValidated: Date.now(),
    cachedAt: Date.now(),
    ...overrides,
  };
}

function createDeps(status: SubscriptionStatus): SubscriptionSectionDeps {
  return {
    getSubscriptionStatus: mock(async () => status),
    getCheckoutUrl: mock(async (plan: 'monthly' | 'annual', _email: string) => ({
      checkoutUrl: `https://checkout.example/${plan}`,
    })),
    getBillingPortalUrl: mock(async () => ({
      portalUrl: 'https://billing.example/portal',
    })),
    openBackgroundTab: mock(async (_url: string) => {}),
  };
}

describe('SubscriptionSection', () => {
  it('trial state shows days remaining', async () => {
    const now = new Date('2026-02-10T00:00:00.000Z').getTime();
    const section = createSubscriptionSection(
      createDeps(
        createStatus({
          tier: 'trial',
          trial: true,
          expiresAt: '2026-02-20T00:00:00.000Z',
        }),
      ),
      { now: () => now },
    );

    await section.load();
    const state = section.getState();

    expect(state.tier).toBe('trial');
    expect(state.header).toBe('Free Trial Active');
    expect(state.trialDaysRemaining).toBe(10);
    expect(state.trialProgressPercent).toBeGreaterThan(0);
  });

  it('free state shows upgrade CTA', async () => {
    const section = createSubscriptionSection(
      createDeps(
        createStatus({
          tier: 'free',
          trial: false,
        }),
      ),
    );

    await section.load();
    const state = section.getState();

    expect(state.tier).toBe('free');
    expect(state.header).toBe('Free Plan');
    expect(state.showStartTrial).toBe(true);
    expect(state.lockedFeatures).toEqual([
      'Discovery Feed',
      'Web Summaries',
      'Browser Agent',
      'Temporal Routines',
    ]);
  });

  it('premium state shows manage button data', async () => {
    const section = createSubscriptionSection(
      createDeps(
        createStatus({
          tier: 'premium',
          expiresAt: '2026-03-25T00:00:00.000Z',
        }),
      ),
    );

    await section.load();
    const state = section.getState();

    expect(state.tier).toBe('premium');
    expect(state.header).toBe('Premium Active');
    expect(state.renewalDateLabel).toContain('Mar');
  });

  it('upgrade action calls getCheckoutUrl then openBackgroundTab', async () => {
    const deps = createDeps(
      createStatus({
        tier: 'free',
      }),
    );
    const section = createSubscriptionSection(deps);

    await section.load();
    await section.startCheckout('annual');

    expect(deps.getCheckoutUrl).toHaveBeenCalledWith('annual', '');
    expect(deps.openBackgroundTab).toHaveBeenCalledWith('https://checkout.example/annual');
  });
});
