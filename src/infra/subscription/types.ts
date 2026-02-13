export type SubscriptionTier = 'free' | 'trial' | 'premium';

export interface SubscriptionStatus {
  tier: SubscriptionTier;
  trial: boolean;
  expiresAt: string;
  featuresEnabled: string[];
  lastValidated: number;
  cachedAt: number;
}

export interface CheckoutRequest {
  plan: 'monthly' | 'annual';
  email: string;
}

export interface CheckoutResponse {
  checkoutUrl: string;
}
