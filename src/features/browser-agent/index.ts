import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

const browserAgentModule: FeatureModule = {
  id: 'browser-agent',
  shouldActivate: () => true,
  mount: () => {
    /* UI lives in the side panel (sidepanel/App.tsx), not content script */
  },
  unmount: () => {},
};

export default browserAgentModule;
