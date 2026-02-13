import type { FeatureModule } from '../../infra/ui/feature-registry.ts';

// Temporal routines are background-driven (alarm-based), not content-script-driven.
// Workspace preparation and concierge notifications require background permissions
// (tab creation, chrome.notifications). See background/index.ts for the actual wiring.
// The content script feature module intentionally does nothing.
const temporalRoutinesModule: FeatureModule = {
  id: 'temporal-routines',
  shouldActivate: () => false,
  mount: (_container) => {},
  unmount: () => {},
};

export { WorkspacePreparer } from './workspace-preparer.ts';
export type { WorkspacePreparerDeps, PrepareOptions } from './workspace-preparer.ts';
export { DigitalConcierge } from './concierge.ts';
export type { ConciergeDeps } from './concierge.ts';
export default temporalRoutinesModule;
