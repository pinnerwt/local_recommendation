import { defineExtensionMessaging } from '@webext-core/messaging';
import type { SubscriptionStatus } from '../subscription/types.ts';

// ── Domain Types ─────────────────────────────────────────────────────

export interface LlmConfig {
  url: string;
  apiKey: string;
  model: string;
}

export interface Settings {
  llm: LlmConfig;
  breathingLightColor: string;
  breathingLightEnabled: boolean;
}

export interface FeatureToggles {
  'predictive-preload': boolean;
  'web-summaries': boolean;
  'auto-interactions': boolean;
  'content-filter': boolean;
  'discovery-feed': boolean;
  'temporal-routines': boolean;
  'intent-labeling': boolean;
  'browser-agent': boolean;
}

export type FeatureId = keyof FeatureToggles;

export interface CompletionRequest {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  featureId: FeatureId | 'system';
  stream?: boolean;
  maxTokens?: number;
}

export interface UserSignal {
  type: 'dwell' | 'scroll' | 'click' | 'bounce' | 'return-visit';
  url: string;
  domain: string;
  value: number;
  timestamp: number;
}

export interface BrowsingContext {
  url: string;
  domain: string;
  title: string;
  topics: string[];
}

export interface RecommendedPage {
  url: string;
  title: string;
  summary: string;
  score: number;
  source: 'in-network' | 'out-of-network' | 'trending';
}

export interface ExtractionPlan {
  version: number;
  domain: string;
  selectors: Record<string, string>;
  transforms: Array<{ field: string; op: string }>;
  contentSelector: string;
  stripSelectors: string[];
}

export interface TokenUsage {
  featureId: string;
  inputTokens: number;
  outputTokens: number;
  timestamp: number;
}

// ── Protocol Map ─────────────────────────────────────────────────────

export interface ProtocolMap {
  // Settings
  getSettings(): Settings;
  updateSettings(data: Partial<Settings>): void;

  // Domain management
  isDomainWhitelisted(data: { domain: string }): boolean;
  toggleDomain(data: { domain: string }): boolean;
  getWhitelistedDomains(): string[];
  getFilterMode(): 'whitelist' | 'blacklist';
  setFilterMode(data: { mode: 'whitelist' | 'blacklist' }): void;
  muteDomain(data: { domain: string; durationMs: number }): void;
  isDomainMuted(data: { domain: string }): boolean;

  // LLM
  requestCompletion(data: CompletionRequest): string; // returns job ID
  cancelCompletion(data: { jobId: string }): void;

  // Features
  getFeatureToggles(): FeatureToggles;
  toggleFeature(data: { featureId: FeatureId; enabled: boolean }): void;

  getSubscriptionStatus(): SubscriptionStatus;
  activateTrial(data: { fingerprint: string }): {
    licenseToken: string;
    status: SubscriptionStatus;
  };
  refreshLicense(): SubscriptionStatus;
  getCheckoutUrl(data: {
    plan: 'monthly' | 'annual';
    email: string;
  }): { checkoutUrl: string };
  getBillingPortalUrl(): { portalUrl: string };

  // Recommendations
  getRecommendations(data: BrowsingContext): RecommendedPage[];

  // Signals
  reportSignal(data: UserSignal): void;

  // Extraction
  getExtractionPlan(data: { domain: string }): ExtractionPlan | null;
  generateExtractionPlan(data: { domain: string; html: string }): string; // returns job ID

  // Token usage
  getTokenUsage(data: { period: 'today' | 'week' | 'month' | 'all' }): TokenUsage[];

  // Tab management
  openBackgroundTab(data: { url: string }): void;
  openSettings(): void;
}

// ── Messaging Instance ───────────────────────────────────────────────

export const { sendMessage, onMessage } =
  defineExtensionMessaging<ProtocolMap>();
