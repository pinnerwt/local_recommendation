import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

export const discoveryFeedFeature: FeatureModule = {
  id: 'discovery-feed',
  shouldActivate: (url: string) => {
    return url.startsWith('chrome://newtab') || url.startsWith('chrome-search://local-ntp');
  },
  mount: (_container: HTMLElement) => {
    return;
  },
  unmount: () => {
    return;
  },
};
