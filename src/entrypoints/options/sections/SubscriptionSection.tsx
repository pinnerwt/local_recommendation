import { useEffect, useRef, useState } from 'react';
import { sendMessage } from '../../../infra/messaging/rpc.ts';
import type { SubscriptionStatus } from '../../../infra/subscription/types.ts';
import { createSectionDeps, type SubscriptionDeps } from '../section-config.ts';

const TRIAL_LENGTH_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface SubscriptionSectionState {
  tier: SubscriptionStatus['tier'];
  header: string;
  trialDaysRemaining: number;
  trialProgressPercent: number;
  renewalDateLabel: string;
  showStartTrial: boolean;
  lockedFeatures: string[];
}

export type SubscriptionSectionDeps = SubscriptionDeps;

type Clock = {
  now: () => number;
};

const LOCKED_FEATURES = [
  'Discovery Feed',
  'Web Summaries',
  'Browser Agent',
  'Temporal Routines',
];

const INITIAL_STATE: SubscriptionSectionState = {
  tier: 'free',
  header: 'Free Plan',
  trialDaysRemaining: 0,
  trialProgressPercent: 0,
  renewalDateLabel: '',
  showStartTrial: false,
  lockedFeatures: LOCKED_FEATURES,
};

function formatDateLabel(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown';
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getDaysRemaining(expiresAt: string, now: number): number {
  const expiresMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expiresMs)) {
    return 0;
  }
  return Math.max(0, Math.ceil((expiresMs - now) / MS_PER_DAY));
}

function toState(status: SubscriptionStatus, now: number): SubscriptionSectionState {
  if (status.tier === 'trial') {
    const trialDaysRemaining = getDaysRemaining(status.expiresAt, now);
    const elapsedDays = Math.max(0, TRIAL_LENGTH_DAYS - trialDaysRemaining);
    const trialProgressPercent = Math.min(100, Math.round((elapsedDays / TRIAL_LENGTH_DAYS) * 100));

    return {
      tier: 'trial',
      header: 'Free Trial Active',
      trialDaysRemaining,
      trialProgressPercent,
      renewalDateLabel: '',
      showStartTrial: false,
      lockedFeatures: LOCKED_FEATURES,
    };
  }

  if (status.tier === 'premium') {
    return {
      tier: 'premium',
      header: 'Premium Active',
      trialDaysRemaining: 0,
      trialProgressPercent: 100,
      renewalDateLabel: formatDateLabel(status.expiresAt),
      showStartTrial: false,
      lockedFeatures: [],
    };
  }

  return {
    tier: 'free',
    header: 'Free Plan',
    trialDaysRemaining: 0,
    trialProgressPercent: 0,
    renewalDateLabel: '',
    showStartTrial: !status.trial,
    lockedFeatures: LOCKED_FEATURES,
  };
}

export function createSubscriptionSection(deps: SubscriptionSectionDeps, clock: Clock = { now: Date.now }) {
  let state: SubscriptionSectionState = { ...INITIAL_STATE };

  return {
    getState(): SubscriptionSectionState {
      return { ...state, lockedFeatures: [...state.lockedFeatures] };
    },

    async load(): Promise<SubscriptionSectionState> {
      const status = await deps.getSubscriptionStatus();
      state = toState(status, clock.now());
      return this.getState();
    },

    async startCheckout(plan: 'monthly' | 'annual'): Promise<void> {
      const result = await deps.getCheckoutUrl(plan, '');
      await deps.openBackgroundTab(result.checkoutUrl);
    },

    async openBillingPortal(): Promise<void> {
      const result = await deps.getBillingPortalUrl();
      await deps.openBackgroundTab(result.portalUrl);
    },
  };
}

export function SubscriptionSectionUI() {
  const controllerRef = useRef(createSubscriptionSection(createSectionDeps('subscription', sendMessage)));
  const [state, setState] = useState<SubscriptionSectionState>(controllerRef.current.getState());

  useEffect(() => {
    void controllerRef.current.load().then(setState);
  }, []);

  return (
    <div style={styles.root}>
      <h3 style={styles.header}>{state.header}</h3>

      {state.tier === 'trial' && (
        <>
          <p style={styles.meta}>Days remaining: {state.trialDaysRemaining}</p>
          <div style={styles.progressTrack}>
            <div style={{ ...styles.progressFill, width: `${state.trialProgressPercent}%` }} />
          </div>
          <div style={styles.buttonGroup}>
            <button
              type="button"
              onClick={() => void controllerRef.current.startCheckout('monthly')}
              style={styles.primaryButton}
            >
              Upgrade to Premium - $7/mo
            </button>
            <button
              type="button"
              onClick={() => void controllerRef.current.startCheckout('annual')}
              style={styles.secondaryButton}
            >
              Upgrade to Premium - $49/yr (Save 42%)
            </button>
          </div>
        </>
      )}

      {state.tier === 'free' && (
        <>
          <ul style={styles.lockedList}>
            {state.lockedFeatures.map((feature) => (
              <li key={feature} style={styles.lockedItem}>
                {feature}
              </li>
            ))}
          </ul>
          <div style={styles.buttonGroup}>
            <button
              type="button"
              onClick={() => void controllerRef.current.startCheckout('monthly')}
              style={styles.primaryButton}
            >
              Upgrade - $7/month
            </button>
            <button
              type="button"
              onClick={() => void controllerRef.current.startCheckout('annual')}
              style={styles.secondaryButton}
            >
              Upgrade - $49/year (Save 42%)
            </button>
            {state.showStartTrial && (
              <button type="button" style={styles.tertiaryButton}>
                Start Free Trial
              </button>
            )}
          </div>
        </>
      )}

      {state.tier === 'premium' && (
        <div style={styles.buttonGroup}>
          <p style={styles.meta}>Renews on {state.renewalDateLabel}</p>
          <button
            type="button"
            onClick={() => void controllerRef.current.openBillingPortal()}
            style={styles.primaryButton}
          >
            Manage Subscription
          </button>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  header: {
    margin: 0,
    fontSize: 18,
    fontWeight: 700,
    color: '#111827',
  },
  meta: {
    margin: 0,
    color: '#4b5563',
    fontSize: 13,
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#e5e7eb',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3b82f6',
    transition: 'width 0.2s ease',
  },
  buttonGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    marginTop: 2,
  },
  primaryButton: {
    padding: '8px 12px',
    fontSize: 13,
    fontWeight: 600,
    border: 'none',
    borderRadius: 6,
    backgroundColor: '#3b82f6',
    color: '#ffffff',
    cursor: 'pointer',
    textAlign: 'left',
  },
  secondaryButton: {
    padding: '8px 12px',
    fontSize: 13,
    fontWeight: 500,
    border: '1px solid #bfdbfe',
    borderRadius: 6,
    backgroundColor: '#eff6ff',
    color: '#1d4ed8',
    cursor: 'pointer',
    textAlign: 'left',
  },
  tertiaryButton: {
    padding: '8px 12px',
    fontSize: 13,
    fontWeight: 500,
    border: '1px solid #d1d5db',
    borderRadius: 6,
    backgroundColor: '#ffffff',
    color: '#374151',
    cursor: 'default',
    textAlign: 'left',
  },
  lockedList: {
    margin: 0,
    paddingLeft: 18,
    display: 'grid',
    gap: 4,
  },
  lockedItem: {
    fontSize: 13,
    color: '#374151',
  },
};
