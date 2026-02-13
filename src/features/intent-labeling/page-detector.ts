export interface LinkInfo {
  url: string;
  text: string;
  selector: string;
}

export interface PageDetectorDeps {
  getMainContentLinks: () => LinkInfo[];
}

const LINK_HEAVY_THRESHOLD = 10;

export function isLinkHeavyPage(linkCount: number): boolean {
  return linkCount > LINK_HEAVY_THRESHOLD;
}

export function detectLinkHeavyPage(deps: PageDetectorDeps): boolean {
  return isLinkHeavyPage(deps.getMainContentLinks().length);
}
