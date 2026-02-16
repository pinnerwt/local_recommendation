import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { AttentionScoreTracker } from './attention-score.ts';
import { DistractionDetector } from './distraction-detector.ts';
import { Highlighter } from './highlighter.ts';
import { SectionDimmer } from './section-dimmer.ts';

let overlayRoot: HTMLDivElement | null = null;
let mutationObserver: MutationObserver | null = null;
let distractionIntervalId: ReturnType<typeof setInterval> | null = null;
let warningBanner: HTMLDivElement | null = null;

let tracker: AttentionScoreTracker | null = null;
let dimmer: SectionDimmer | null = null;
let highlighter: Highlighter | null = null;
let detector: DistractionDetector | null = null;

let cachedEmbedding: Record<string, number> | null = null;
const log = createLogger('feature:content-filter');

const sectionScores = new Map<
  string,
  { element: HTMLElement; score: number; topic: string }
>();
const processedSections = new Set<HTMLElement>();
const cleanupHandlers = new Map<HTMLElement, Array<() => void>>();
const originalStyles = new Map<
  HTMLElement,
  { opacity: string; transition: string; borderLeft: string }
>();
const activeTooltips = new Set<HTMLDivElement>();

let sectionCounter = 0;
let lowValueElapsedMs = 0;

const SECTION_SELECTOR = 'article, section, [role=main] > div, main > div';
const TOOLTIP_ATTR = 'data-content-filter-tooltip';
const WARNING_ATTR = 'data-content-filter-warning';
const OVERLAY_ATTR = 'data-content-filter-overlay';
const SECTION_ID_ATTR = 'data-content-filter-section-id';

const LOW_SCORE_THRESHOLD = 30;
const HIGH_SCORE_THRESHOLD = 80;
const TICK_INTERVAL_MS = 10_000;

const STOPWORDS = new Set([
  'the',
  'this',
  'that',
  'with',
  'from',
  'have',
  'about',
  'your',
  'into',
  'there',
  'their',
  'were',
  'which',
  'would',
  'could',
  'should',
]);

function toDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch (e) {
    log.error('domain extraction failed', e);
    return '';
  }
}

function getCurrentUrl(): string {
  const href = window.location?.href;
  if (href && href.length > 0) {
    return href;
  }
  const fallback = document.URL;
  if (fallback && fallback.length > 0) {
    return fallback;
  }
  return 'about:blank';
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));
}

function extractTopicsFromText(text: string): string[] {
  const tokens = tokenize(text);
  const frequencies = new Map<string, number>();
  for (const token of tokens) {
    frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  }
  return [...frequencies.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([topic]) => topic);
}

function embeddingFromRecommendations(
  recommendations: Array<{ title: string; summary: string }>,
): Record<string, number> {
  const embedding: Record<string, number> = {};
  for (const recommendation of recommendations) {
    const text = `${recommendation.title} ${recommendation.summary}`;
    for (const token of tokenize(text)) {
      embedding[token] = (embedding[token] ?? 0) + 1;
    }
  }
  return embedding;
}

async function getUserEmbedding(): Promise<Record<string, number>> {
  if (cachedEmbedding) {
    return cachedEmbedding;
  }

  const pageTopics = extractTopicsFromText(document.body?.textContent ?? '');
  const currentUrl = getCurrentUrl();
  const recommendations = await sendMessage('getRecommendations', {
    url: currentUrl,
    domain: toDomain(currentUrl),
    title: document.title ?? '',
    topics: pageTopics,
  });

  cachedEmbedding = embeddingFromRecommendations(recommendations);
  if (Object.keys(cachedEmbedding).length === 0) {
    const fallbackEmbedding: Record<string, number> = {};
    for (const topic of pageTopics) {
      fallbackEmbedding[topic] = 1;
    }
    cachedEmbedding = fallbackEmbedding;
  }

  return cachedEmbedding;
}

function ensureOriginalStyles(element: HTMLElement): void {
  if (originalStyles.has(element)) {
    return;
  }
  originalStyles.set(element, {
    opacity: element.style.opacity,
    transition: element.style.transition,
    borderLeft: element.style.borderLeft,
  });
}

function getOrCreateSectionId(element: HTMLElement): string {
  const existing = element.getAttribute(SECTION_ID_ATTR);
  if (existing) {
    return existing;
  }

  const id = element.id || `content-filter-section-${sectionCounter}`;
  sectionCounter += 1;
  element.setAttribute(SECTION_ID_ATTR, id);
  return id;
}

function addCleanup(element: HTMLElement, cleanup: () => void): void {
  const handlers = cleanupHandlers.get(element) ?? [];
  handlers.push(cleanup);
  cleanupHandlers.set(element, handlers);
}

function addListener(
  element: HTMLElement,
  eventType: string,
  listener: EventListener,
): void {
  element.addEventListener(eventType, listener);
  addCleanup(element, () => {
    element.removeEventListener(eventType, listener);
  });
}

function clearActiveTooltips(): void {
  for (const tooltip of activeTooltips) {
    tooltip.remove();
  }
  activeTooltips.clear();
}

function createTooltip(text: string, anchor: HTMLElement): void {
  clearActiveTooltips();
  if (!overlayRoot) {
    return;
  }

  const rect = anchor.getBoundingClientRect();
  const tooltip = document.createElement('div');
  tooltip.setAttribute(TOOLTIP_ATTR, 'true');
  tooltip.style.position = 'fixed';
  tooltip.style.top = `${Math.max(8, rect.top - 30)}px`;
  tooltip.style.left = `${Math.max(8, rect.left)}px`;
  tooltip.style.padding = '6px 8px';
  tooltip.style.borderRadius = '6px';
  tooltip.style.background = '#172033';
  tooltip.style.color = '#f8fafc';
  tooltip.style.fontSize = '12px';
  tooltip.style.zIndex = '2147483647';
  tooltip.textContent = text;

  overlayRoot.appendChild(tooltip);
  activeTooltips.add(tooltip);
}

function showWarningBanner(message: string): void {
  if (!overlayRoot) {
    return;
  }
  if (!warningBanner) {
    warningBanner = document.createElement('div');
    warningBanner.setAttribute(WARNING_ATTR, 'true');
    warningBanner.style.position = 'fixed';
    warningBanner.style.top = '0';
    warningBanner.style.left = '0';
    warningBanner.style.right = '0';
    warningBanner.style.padding = '10px 14px';
    warningBanner.style.background = '#fef2f2';
    warningBanner.style.borderBottom = '1px solid #fecaca';
    warningBanner.style.color = '#7f1d1d';
    warningBanner.style.fontSize = '13px';
    warningBanner.style.fontWeight = '600';
    warningBanner.style.zIndex = '2147483647';
    overlayRoot.appendChild(warningBanner);
  }
  warningBanner.textContent = message;
}

function getVisibleSectionScore(): number {
  const viewportHeight = window.innerHeight || 0;
  const focusLine = viewportHeight * 0.5;
  for (const { element, score } of sectionScores.values()) {
    const rect = element.getBoundingClientRect();
    if (rect.top <= focusLine && rect.bottom >= focusLine) {
      return score;
    }
  }

  const first = sectionScores.values().next().value;
  return first ? first.score : 50;
}

function applyDim(sectionId: string, score: number, topic: string, element: HTMLElement): void {
  if (!dimmer || !dimmer.shouldDim(score)) {
    return;
  }

  ensureOriginalStyles(element);
  element.style.transition = 'opacity 0.3s';
  element.style.opacity = '0.3';
  dimmer.state.dimmedSections.set(sectionId, true);

  const clickHandler = () => {
    if (!dimmer) {
      return;
    }
    dimmer.undim(sectionId, topic);
    element.style.opacity = '1';
    const currentUrl = getCurrentUrl();
    void sendMessage('reportSignal', {
      type: 'click',
      url: currentUrl,
      domain: toDomain(currentUrl),
      value: 1,
      timestamp: Date.now(),
    });
  };
  addListener(element, 'click', clickHandler);
}

function applyHighlight(
  sectionId: string,
  score: number,
  topic: string,
  element: HTMLElement,
): void {
  if (!highlighter || score <= HIGH_SCORE_THRESHOLD) {
    return;
  }

  const reason = `Top match for ${topic} (score ${score})`;
  const highlighted = highlighter.addHighlight(sectionId, reason, score);
  if (!highlighted) {
    return;
  }

  ensureOriginalStyles(element);
  element.style.borderLeft = '3px solid #22c55e';

  addListener(element, 'mouseenter', () => {
    const text = highlighter?.getReason(sectionId) ?? reason;
    createTooltip(text, element);
  });
  addListener(element, 'mouseleave', () => {
    clearActiveTooltips();
  });
}

function collectSectionCandidates(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll(SECTION_SELECTOR)].filter(
    (element): element is HTMLElement => element instanceof HTMLElement,
  );
}

function isTrackedNode(element: HTMLElement): boolean {
  if (element.matches(SECTION_SELECTOR)) {
    return true;
  }

  if (element.tagName !== 'DIV') {
    return false;
  }

  const parent = element.parentElement;
  if (!parent) {
    return false;
  }
  if (parent.tagName === 'MAIN') {
    return true;
  }
  return parent.getAttribute('role') === 'main';
}

async function processSection(element: HTMLElement): Promise<void> {
  if (processedSections.has(element) || !tracker) {
    return;
  }
  processedSections.add(element);

  const sectionId = getOrCreateSectionId(element);
  const sectionTopics = extractTopicsFromText(element.textContent ?? '');
  const sectionTopic = sectionTopics[0] ?? 'general';
  const score = await tracker.computeInitialScore(sectionTopics);

  sectionScores.set(sectionId, {
    element,
    score,
    topic: sectionTopic,
  });

  applyDim(sectionId, score, sectionTopic, element);
  applyHighlight(sectionId, score, sectionTopic, element);
}

function observeMutations(): void {
  if (!document.body) {
    return;
  }

  mutationObserver = new MutationObserver((mutations) => {
    const nextSections: HTMLElement[] = [];
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (!(node instanceof HTMLElement)) {
          continue;
        }

        if (
          (node.tagName === 'ARTICLE' ||
            node.tagName === 'SECTION' ||
            node.tagName === 'DIV') &&
          isTrackedNode(node)
        ) {
          nextSections.push(node);
        }

        for (const child of collectSectionCandidates(node)) {
          nextSections.push(child);
        }
      }
    }

    for (const section of nextSections) {
      void processSection(section);
    }
  });

  mutationObserver.observe(document.body, { childList: true, subtree: true });
}

function startDistractionDetection(): void {
  if (!detector) {
    return;
  }
  lowValueElapsedMs = 0;
  distractionIntervalId = setInterval(() => {
    const currentScore = getVisibleSectionScore();
    if (currentScore < LOW_SCORE_THRESHOLD) {
      lowValueElapsedMs += TICK_INTERVAL_MS;
    } else {
      lowValueElapsedMs = 0;
    }
    detector?.tick(currentScore, lowValueElapsedMs);
  }, TICK_INTERVAL_MS);
}

async function setupSections(): Promise<void> {
  const sections = collectSectionCandidates(document);
  for (const section of sections) {
    await processSection(section);
  }
}

async function initialize(): Promise<void> {
  tracker = new AttentionScoreTracker({
    scoreTopics: async (topics) => sendMessage('scoreTopics', { topics }),
    getPageTopics: () => extractTopicsFromText(document.body?.textContent ?? ''),
  });
  dimmer = new SectionDimmer({
    onFeedback: () => {},
  });
  highlighter = new Highlighter();
  detector = new DistractionDetector({
    onWarn: (message) => {
      showWarningBanner(message);
    },
  });

  await setupSections();
  observeMutations();
  startDistractionDetection();
}

const contentFilterModule: FeatureModule = {
  id: 'content-filter',
  shouldActivate: () => true,
  mount: (container) => {
    if (overlayRoot) {
      return;
    }

    overlayRoot = document.createElement('div');
    overlayRoot.setAttribute(OVERLAY_ATTR, 'true');
    overlayRoot.style.position = 'absolute';
    overlayRoot.style.inset = '0';
    overlayRoot.style.pointerEvents = 'none';
    container.appendChild(overlayRoot);

    void initialize();
  },
  unmount: () => {
    mutationObserver?.disconnect();
    mutationObserver = null;

    if (distractionIntervalId !== null) {
      clearInterval(distractionIntervalId);
      distractionIntervalId = null;
    }

    for (const [element, handlers] of cleanupHandlers.entries()) {
      for (const handler of handlers) {
        handler();
      }
      const original = originalStyles.get(element);
      if (original) {
        element.style.opacity = original.opacity;
        element.style.transition = original.transition;
        element.style.borderLeft = original.borderLeft;
      }
    }

    cleanupHandlers.clear();
    originalStyles.clear();
    sectionScores.clear();
    processedSections.clear();
    clearActiveTooltips();

    warningBanner?.remove();
    warningBanner = null;

    dimmer?.clearAll();
    highlighter?.clearAll();
    detector?.reset();

    dimmer = null;
    highlighter = null;
    detector = null;
    tracker = null;
    lowValueElapsedMs = 0;

    if (!overlayRoot) {
      return;
    }
    overlayRoot.remove();
    overlayRoot = null;
  },
};

export default contentFilterModule;
