export interface DimmerDeps {
  onFeedback: (topic: string, type: 'positive') => void;
}

export interface SectionDimState {
  dimmedSections: Map<string, boolean>;
}

const DIM_SCORE_THRESHOLD = 30;

export class SectionDimmer {
  readonly state: SectionDimState = {
    dimmedSections: new Map<string, boolean>(),
  };

  constructor(private readonly deps: DimmerDeps) {}

  shouldDim(sectionScore: number): boolean {
    return sectionScore < DIM_SCORE_THRESHOLD;
  }

  undim(sectionId: string, sectionTopic: string): void {
    this.state.dimmedSections.set(sectionId, false);
    this.deps.onFeedback(sectionTopic, 'positive');
  }

  getDimState(sectionId: string): boolean {
    return this.state.dimmedSections.get(sectionId) ?? false;
  }

  clearAll(): void {
    this.state.dimmedSections.clear();
  }
}
