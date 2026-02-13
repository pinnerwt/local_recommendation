import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

let root: HTMLDivElement | null = null;

const browserAgentModule: FeatureModule = {
  id: 'browser-agent',
  shouldActivate: () => true,
  mount: (container) => {
    if (root) {
      return;
    }

    root = document.createElement('div');
    root.setAttribute('data-feature', 'browser-agent');
    root.textContent = 'Browser Agent Ready';
    container.appendChild(root);
  },
  unmount: () => {
    root?.remove();
    root = null;
  },
};

export default browserAgentModule;
