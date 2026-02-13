import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

const intentLabelingModule: FeatureModule = {
  id: 'intent-labeling',
  shouldActivate: () => true,
  mount: (_container) => {},
  unmount: () => {},
};

export default intentLabelingModule;
