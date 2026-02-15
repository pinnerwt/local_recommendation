import { sendMessage } from '../../infra/messaging/rpc.ts';
import { mountShadowRoot } from '../../infra/ui/shadow-root.ts';
import { FeatureRegistry } from '../../infra/ui/feature-registry.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { measureAsync } from '../../infra/performance/measure.ts';
import { BreathingLight } from '../../infra/ui/breathing-light.ts';
import predictivePreload from '../../features/predictive-preload/index.ts';
import webSummaries from '../../features/web-summaries/index.ts';
import autoInteractions from '../../features/auto-interactions/index.ts';
import contentFilter from '../../features/content-filter/index.ts';
import { discoveryFeedFeature } from '../../features/discovery-feed/index.ts';
import temporalRoutines from '../../features/temporal-routines/index.ts';
import intentLabeling from '../../features/intent-labeling/index.ts';
import browserAgent from '../../features/browser-agent/index.ts';
import {
  SignalCollector,
  type SignalReporter,
} from '../../infra/recommendation/signal-collector.ts';
import { mergeTogglesWithEntitlements } from '../../infra/subscription/license.ts';
import type { ContentScriptMessage, ExtractionPlan, FeatureToggles } from '../../infra/messaging/contracts.ts';
import type { SubscriptionStatus } from '../../infra/subscription/types.ts';

export interface BootstrapDeps {
  isDomainWhitelisted: (domain: string) => Promise<boolean>;
  isDomainMuted: (domain: string) => Promise<boolean>;
  getFeatureToggles: () => Promise<FeatureToggles>;
  getSubscriptionStatus: () => Promise<SubscriptionStatus>;
  getExtractionPlan: (domain: string) => Promise<ExtractionPlan | null>;
  generateExtractionPlan: (domain: string, html: string) => Promise<void>;
  mountShadowRoot: (doc: Document) => { container: HTMLElement };
  createRegistry: () => FeatureRegistry;
  createSignalCollector: (
    reporter: SignalReporter,
    page: { url: string; domain: string },
  ) => SignalCollector;
  getSignalReporter: () => SignalReporter;
  getCurrentUrl: () => string;
  getDocumentHtml: () => string;
}

export interface BootstrapResult {
  activated: boolean;
  registry?: FeatureRegistry;
  collector?: SignalCollector;
}

let breathingLightListenerRegistered = false;

const log = createLogger('content:bootstrap');

export function registerBreathingLightListener(): void {
  if (breathingLightListenerRegistered) {
    return;
  }

  breathingLightListenerRegistered = true;
  chrome.runtime.onMessage.addListener((message: ContentScriptMessage, _sender, _sendResponse) => {
    if (message?.type === 'enableBreathingLight') {
      void (async () => {
        const settings = await sendMessage('getSettings');
        if (settings.breathingLightEnabled) {
          const breathingLight = new BreathingLight(document, {
            color: settings.breathingLightColor,
          });
          breathingLight.enable();
        }
      })();
    }

    if (message?.type === 'toggleVisualizer') {
      void (async () => {
        const { activateOverlays, deactivateOverlays } = await import('../../features/extraction-plan-visualizer/index.ts');
        if (message.active) {
          try {
            const domain = new URL(window.location.href).hostname;
            const plan = await sendMessage('getExtractionPlan', { domain });
            activateOverlays(plan ?? undefined);
          } catch {
            activateOverlays();
          }
        } else {
          deactivateOverlays();
        }
      })();
    }

    if (message?.type === 'refreshVisualizer') {
      void (async () => {
        const { isVisualizerActive, activateOverlays } = await import('../../features/extraction-plan-visualizer/index.ts');
        if (isVisualizerActive()) {
          try {
            const domain = new URL(window.location.href).hostname;
            const plan = await sendMessage('getExtractionPlan', { domain });
            activateOverlays(plan ?? undefined);
          } catch { /* ignore */ }
        }
      })();
    }

    return undefined;
  });
}

export async function bootstrapContentScript(
  deps: BootstrapDeps,
): Promise<BootstrapResult> {
  const url = deps.getCurrentUrl();
  const domain = new URL(url).hostname;

  log.info('checking domain whitelist', { domain });
  const whitelisted = await deps.isDomainWhitelisted(domain);
  if (!whitelisted) {
    log.info('domain not whitelisted, skipping', { domain });
    return { activated: false };
  }

  const muted = await deps.isDomainMuted(domain);
  if (muted) {
    log.info('domain muted, skipping', { domain });
    return { activated: false };
  }

  return measureAsync('bootstrap:total', async () => {
    const { container } = deps.mountShadowRoot(document);

    const toggles = await deps.getFeatureToggles();
    log.debug('fetching subscription status');
    const subscriptionStatus = await deps.getSubscriptionStatus();
    log.debug('subscription status received', { tier: subscriptionStatus.tier });
    const mergedToggles = mergeTogglesWithEntitlements(toggles as FeatureToggles, subscriptionStatus);

    let plan: ExtractionPlan | null = null;
    try {
      plan = await deps.getExtractionPlan(domain);
      if (plan && !plan.primaryLinkSelector) {
        plan = null;
      }
      if (!plan) {
        void deps.generateExtractionPlan(domain, deps.getDocumentHtml());
      }
    } catch (e) {
      log.error('plan resolution failed', e);
    }

    const registry = deps.createRegistry();

    registry.register(predictivePreload);
    registry.register(webSummaries);
    registry.register(autoInteractions);
    registry.register(contentFilter);
    registry.register(discoveryFeedFeature);
    registry.register(temporalRoutines);
    registry.register(intentLabeling);
    registry.register(browserAgent);

    log.info('activating features', { domain, toggleCount: Object.keys(mergedToggles).length });
    await measureAsync('bootstrap:activateAll', async () => {
      registry.activateAll(container, { url, domain }, mergedToggles as unknown as Record<string, boolean>, plan ?? undefined);
    }, { domain, featureCount: Object.keys(mergedToggles).length });

    const reporter = deps.getSignalReporter();
    const collector = deps.createSignalCollector(reporter, { url, domain });
    collector.startDwellTracking(Date.now());

    log.info('bootstrap complete', { domain, activeFeatures: registry.getActive() });
    return { activated: true, registry, collector };
  }, { domain });
}

export default defineContentScript({
  matches: ['<all_urls>'],
  cssInjectionMode: 'ui',

  async main() {
    registerBreathingLightListener();
    await bootstrapContentScript({
      isDomainWhitelisted: async (domain: string) =>
        sendMessage('isDomainWhitelisted', { domain }),
      isDomainMuted: async (domain: string) =>
        sendMessage('isDomainMuted', { domain }),
      getFeatureToggles: async () => {
        const toggles = await sendMessage('getFeatureToggles', undefined);
        return {
          'predictive-preload': toggles['predictive-preload'],
          'web-summaries': toggles['web-summaries'],
          'auto-interactions': toggles['auto-interactions'],
          'content-filter': toggles['content-filter'],
          'discovery-feed': toggles['discovery-feed'],
          'temporal-routines': toggles['temporal-routines'],
          'intent-labeling': toggles['intent-labeling'],
          'browser-agent': toggles['browser-agent'],
        };
      },
      getSubscriptionStatus: async () => sendMessage('getSubscriptionStatus'),
      getExtractionPlan: async (domain: string) => {
        const result = await sendMessage('getExtractionPlan', { domain });
        return result ?? null;
      },
      generateExtractionPlan: async (domain: string, html: string) => {
        await sendMessage('generateExtractionPlan', { domain, html });
      },
      mountShadowRoot,
      createRegistry: () => new FeatureRegistry(),
      createSignalCollector: (reporter, page) =>
        new SignalCollector(reporter, page),
      getSignalReporter: () => ({
        report: async (signal) => {
          await sendMessage('reportSignal', signal);
        },
      }),
      getCurrentUrl: () => window.location.href,
      getDocumentHtml: () => document.documentElement.outerHTML,
    });
  },
});
