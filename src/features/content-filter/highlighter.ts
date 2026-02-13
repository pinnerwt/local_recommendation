export interface HighlightState {
  highlightedSections: Map<string, string>;
}

const HIGHLIGHT_THRESHOLD = 80;

export class Highlighter {
  readonly state: HighlightState = {
    highlightedSections: new Map<string, string>(),
  };

  addHighlight(sectionId: string, reason: string, score: number): boolean {
    if (score <= HIGHLIGHT_THRESHOLD) {
      return false;
    }
    this.state.highlightedSections.set(sectionId, reason);
    return true;
  }

  removeHighlight(sectionId: string): void {
    this.state.highlightedSections.delete(sectionId);
  }

  isHighlighted(sectionId: string): boolean {
    return this.state.highlightedSections.has(sectionId);
  }

  getReason(sectionId: string): string | undefined {
    return this.state.highlightedSections.get(sectionId);
  }

  clearAll(): void {
    this.state.highlightedSections.clear();
  }
}
