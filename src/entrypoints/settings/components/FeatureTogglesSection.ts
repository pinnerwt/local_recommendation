export type FeatureId =
  | 'predictive-preload'
  | 'web-summaries'
  | 'auto-interactions'
  | 'content-filter'
  | 'discovery-feed'
  | 'temporal-routines'
  | 'intent-labeling'
  | 'browser-agent';

export interface FeatureTogglesDeps {
  loadToggles: () => Promise<Record<FeatureId, boolean>>;
  saveToggle: (id: FeatureId, enabled: boolean) => Promise<void>;
  loadShowYellow: () => Promise<boolean>;
  saveShowYellow: (enabled: boolean) => Promise<void>;
}

export const ALL_FEATURES: Array<{ id: FeatureId; label: string }> = [
  { id: 'predictive-preload', label: 'Predictive Preload' },
  { id: 'web-summaries', label: 'Web Summaries' },
  { id: 'auto-interactions', label: 'Auto Interactions' },
  { id: 'content-filter', label: 'Content Filter' },
  { id: 'discovery-feed', label: 'Discovery Feed' },
  { id: 'temporal-routines', label: 'Temporal Routines' },
  { id: 'intent-labeling', label: 'Intent Labeling' },
  { id: 'browser-agent', label: 'Browser Agent' },
];

function getDefaultToggles(): Record<FeatureId, boolean> {
  return ALL_FEATURES.reduce<Record<FeatureId, boolean>>((acc, feature) => {
    acc[feature.id] = true;
    return acc;
  }, {} as Record<FeatureId, boolean>);
}

export function createFeatureTogglesSection(deps: FeatureTogglesDeps) {
  let toggles: Record<FeatureId, boolean> = getDefaultToggles();

  return {
    getToggles(): Record<FeatureId, boolean> {
      return { ...toggles };
    },

    async load(): Promise<Record<FeatureId, boolean>> {
      toggles = await deps.loadToggles();
      return { ...toggles };
    },

    async toggle(id: FeatureId, enabled: boolean): Promise<void> {
      toggles = { ...toggles, [id]: enabled };
      await deps.saveToggle(id, enabled);
    },
  };
}
