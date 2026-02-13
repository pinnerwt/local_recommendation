import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

export const discoveryFeedFeature: FeatureModule = {
  id: 'discovery-feed',
  shouldActivate: (url: string) => {
    return url.startsWith('chrome://newtab') || url.startsWith('chrome-search://local-ntp');
  },
  mount: (container: HTMLElement) => {
    container.dispatchEvent(
      new CustomEvent('discovery-feed:mount', { bubbles: true }),
    );
  },
  unmount: () => {
    document.dispatchEvent(
      new CustomEvent('discovery-feed:unmount', { bubbles: true }),
    );
  },
};
