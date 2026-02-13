import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

const temporalRoutinesModule: FeatureModule = {
  id: 'temporal-routines',
  shouldActivate: () => true,
  mount: (_container) => {},
  unmount: () => {},
};

export { WorkspacePreparer } from './workspace-preparer.ts';
export type { WorkspacePreparerDeps, PrepareOptions } from './workspace-preparer.ts';
export { DigitalConcierge } from './concierge.ts';
export type { ConciergeDeps } from './concierge.ts';
export default temporalRoutinesModule;
