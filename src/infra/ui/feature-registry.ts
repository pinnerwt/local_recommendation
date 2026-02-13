export interface PageContext {
  url: string;
  domain: string;
}

export interface FeatureModule {
  id: string;
  shouldActivate: (url: string, context: PageContext) => boolean;
  mount: (container: HTMLElement) => void;
  unmount: () => void;
}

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
  ): void {
    for (const feature of this.registered) {
      if (toggles && toggles[feature.id] === false) continue;
      if (!feature.shouldActivate(context.url, context)) continue;

      feature.mount(container);
      this.activeIds.add(feature.id);
    }
  }

  deactivateAll(): void {
    for (const feature of this.registered) {
      if (this.activeIds.has(feature.id)) {
        feature.unmount();
      }
    }
    this.activeIds.clear();
  }

  getActive(): string[] {
    return [...this.activeIds];
  }
}
