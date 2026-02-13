import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

let mounted = false;

export const discoveryFeedFeature: FeatureModule = {
  id: 'discovery-feed',
  shouldActivate: (url: string) => {
    return url.startsWith('chrome://newtab') || url.startsWith('chrome-search://local-ntp');
  },
  mount: (container: HTMLElement) => {
    if (mounted) return;
    mounted = true;
    container.dispatchEvent(
      new CustomEvent('discovery-feed:mount', { bubbles: true }),
    );
  },
  unmount: () => {
    if (!mounted) return;
    mounted = false;
    document.dispatchEvent(
      new CustomEvent('discovery-feed:unmount', { bubbles: true }),
    );
  },
};
