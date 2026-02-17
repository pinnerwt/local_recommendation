import { defineExtensionMessaging } from '@webext-core/messaging';
import type { SubscriptionStatus } from '../subscription/types.ts';
import type { ToneProfile } from '../tone/types.ts';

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
  showYellowBadges: boolean;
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
  primaryLinkSelector: string;
}

/** Messages sent from sidebar to content script via chrome.tabs.sendMessage. */
export type ContentScriptMessage =
  | { type: 'enableBreathingLight' }
  | { type: 'toggleVisualizer'; active: boolean }
  | { type: 'refreshVisualizer' };

export interface TokenUsage {
  featureId: string;
  inputTokens: number;
  outputTokens: number;
  timestamp: number;
}

export interface LlmHistoryEntry {
  featureId: string;
  model: string;
  messages: Array<{ role: string; content: string }>;
  response: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  timestamp: number;
  error?: string;
  retryCount: number;
}

export interface PerformanceMetric {
  operation: string;
  durationMs: number;
  metadata?: Record<string, unknown>;
  timestamp: number;
}

export interface DebugState {
  features: Record<string, { enabled: boolean; gated: boolean }>;
  llmConfigured: boolean;
  filterMode: 'whitelist' | 'blacklist';
  domainCount: number;
  subscriptionTier: string;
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
  cacheExtractionPlan(data: { domain: string; plan: ExtractionPlan }): void;

  // Token usage
  getTokenUsage(data: { period: 'today' | 'week' | 'month' | 'all' }): TokenUsage[];

  // Tab management
  openBackgroundTab(data: { url: string }): void;
  openSettings(): void;

  // Debug panel
  getDebugState(): DebugState;
  getLlmHistory(data: { limit?: number }): LlmHistoryEntry[];
  getPerformanceMetrics(data: { limit?: number }): PerformanceMetric[];
  getDebugLogs(): Array<{ level: string; component: string; message: string; data?: unknown; timestamp: number }>;
  openDebugPanel(): void;

  // Sync
  getSyncStatus(): { state: string; lastSyncAt: number | null; lastError: string | null; pendingChanges: number };
  triggerSync(): void;
  getSyncMetadata(): { lastSyncTimestamp: number; lastPullTimestamp: number; lastSyncStatus: string; lastSyncError: string | null; pendingChanges: number };

  // Data portability
  exportData(): string;
  importData(data: { json: string; stores: string[] }): { imported: number; skipped: number; failed: number };
  deleteAllData(data: { includeCloud: boolean }): { deleted: boolean };
  getStorageStats(): { counts: Record<string, number>; usageMB: number; quotaMB: number; quotaPercent: number; lastCleanupAt: number };

  // Topic preferences
  getTopicPreferences(): Record<string, number>;
  scoreTopics(data: { topics: string[] }): number;
  bufferEngagementEvent(data: { type: 'positive' | 'negative'; topics: string[]; url: string; emotions?: Record<string, number> }): void;
  embedTexts(data: { texts: string[] }): number[][];
  fetchPageViaTab(data: { url: string }): { content: string } | null;

  classifyTone(data: { text: string }): Record<string, number>;
  loadToneProfile(): ToneProfile | null;
  saveToneProfile(data: { profile: ToneProfile }): void;
}

// ── Messaging Instance ───────────────────────────────────────────────

export const { sendMessage, onMessage } =
  defineExtensionMessaging<ProtocolMap>();
