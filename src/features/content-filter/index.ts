import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

let overlayRoot: HTMLDivElement | null = null;

const contentFilterModule: FeatureModule = {
  id: 'content-filter',
  shouldActivate: () => true,
  mount: (container) => {
    if (overlayRoot) {
      return;
    }

    overlayRoot = document.createElement('div');
    overlayRoot.setAttribute('data-content-filter-overlay', 'true');
    overlayRoot.style.position = 'absolute';
    overlayRoot.style.inset = '0';
    overlayRoot.style.pointerEvents = 'none';
    container.appendChild(overlayRoot);
  },
  unmount: () => {
    if (!overlayRoot) {
      return;
    }
    overlayRoot.remove();
    overlayRoot = null;
  },
};

export default contentFilterModule;
