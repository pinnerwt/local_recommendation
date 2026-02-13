import { sendMessage } from '../../infra/messaging/rpc.ts';
import { mountShadowRoot } from '../../infra/ui/shadow-root.ts';
import { FeatureRegistry } from '../../infra/ui/feature-registry.ts';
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
import type { FeatureToggles } from '../../infra/messaging/contracts.ts';
import type { SubscriptionStatus } from '../../infra/subscription/types.ts';

export interface BootstrapDeps {
  isDomainWhitelisted: (domain: string) => Promise<boolean>;
  isDomainMuted: (domain: string) => Promise<boolean>;
  getFeatureToggles: () => Promise<FeatureToggles>;
  getSubscriptionStatus: () => Promise<SubscriptionStatus>;
  mountShadowRoot: (doc: Document) => { container: HTMLElement };
  createRegistry: () => FeatureRegistry;
  createSignalCollector: (
    reporter: SignalReporter,
    page: { url: string; domain: string },
  ) => SignalCollector;
  getSignalReporter: () => SignalReporter;
  getCurrentUrl: () => string;
}

export interface BootstrapResult {
  activated: boolean;
  registry?: FeatureRegistry;
  collector?: SignalCollector;
}

let breathingLightListenerRegistered = false;

export function registerBreathingLightListener(): void {
  if (breathingLightListenerRegistered) {
    return;
  }

  breathingLightListenerRegistered = true;
  chrome.runtime.onMessage.addListener((message, _sender, _sendResponse) => {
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

    return undefined;
  });
}

export async function bootstrapContentScript(
  deps: BootstrapDeps,
): Promise<BootstrapResult> {
  const url = deps.getCurrentUrl();
  const domain = new URL(url).hostname;

  const whitelisted = await deps.isDomainWhitelisted(domain);
  if (!whitelisted) {
    return { activated: false };
  }

  const muted = await deps.isDomainMuted(domain);
  if (muted) {
    return { activated: false };
  }

  const { container } = deps.mountShadowRoot(document);

  const toggles = await deps.getFeatureToggles();
  const subscriptionStatus = await deps.getSubscriptionStatus();
  const mergedToggles = mergeTogglesWithEntitlements(toggles as FeatureToggles, subscriptionStatus);
  const registry = deps.createRegistry();

  registry.register(predictivePreload);
  registry.register(webSummaries);
  registry.register(autoInteractions);
  registry.register(contentFilter);
  registry.register(discoveryFeedFeature);
  registry.register(temporalRoutines);
  registry.register(intentLabeling);
  registry.register(browserAgent);

  registry.activateAll(container, { url, domain }, mergedToggles as unknown as Record<string, boolean>);

  const reporter = deps.getSignalReporter();
  const collector = deps.createSignalCollector(reporter, { url, domain });
  collector.startDwellTracking(Date.now());

  return { activated: true, registry, collector };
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
    });
  },
});
