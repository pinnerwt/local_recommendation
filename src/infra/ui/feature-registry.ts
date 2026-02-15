import { createLogger } from '../../infra/logging/logger.ts';
import type { ExtractionPlan } from '../../infra/messaging/contracts.ts';

export interface PageContext {
  url: string;
  domain: string;
}

export interface FeatureModule {
  id: string;
  shouldActivate: (url: string, context: PageContext) => boolean;
  mount: (container: HTMLElement, plan?: ExtractionPlan) => void;
  unmount: () => void;
}

const log = createLogger('content:registry');

export class FeatureRegistry {
  private readonly registered: FeatureModule[] = [];
  private readonly activeIds = new Set<string>();

  register(feature: FeatureModule): void {
    this.registered.push(feature);
  }

  getRegistered(): ReadonlyArray<FeatureModule> {
    return this.registered;
  }

  activateAll(
    container: HTMLElement,
    context: PageContext,
    toggles?: Record<string, boolean>,
    plan?: ExtractionPlan,
  ): void {
    for (const feature of this.registered) {
      if (toggles && toggles[feature.id] === false) {
        log.debug('feature skipped (toggle off)', { featureId: feature.id });
        continue;
      }
      if (!feature.shouldActivate(context.url, context)) {
        log.debug('feature skipped (shouldActivate false)', { featureId: feature.id });
        continue;
      }

      feature.mount(container, plan);
      this.activeIds.add(feature.id);
      log.debug('feature mounted', { featureId: feature.id });
    }
  }

  deactivateAll(): void {
    for (const feature of this.registered) {
      if (this.activeIds.has(feature.id)) {
        feature.unmount();
        log.debug('feature unmounted', { featureId: feature.id });
      }
    }
    this.activeIds.clear();
  }

  getActive(): string[] {
    return [...this.activeIds];
  }
}
