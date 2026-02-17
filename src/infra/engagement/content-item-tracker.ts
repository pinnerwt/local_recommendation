export interface ContentItem {
  id: string;
  element: HTMLElement;
  text: string;
  topics: string[];
  emotions: Record<string, number>;
  url?: string;
}

export interface ContentItemTrackerDeps {
  extractTopics: (text: string) => Promise<string[]>;
  extractEmotions: (text: string) => Promise<Record<string, number>>;
  onPositiveEngagement: (item: ContentItem) => void;
  onNegativeEngagement: (item: ContentItem) => void;
  getContentItemSelector: () => string | null;
}

export interface ContentItemTracker {
  observe(): void;
  disconnect(): void;
}

const FALLBACK_SELECTOR = 'article, [role="article"], .post, .card';
const POSITIVE_THRESHOLD_MS = 3000;
const NEGATIVE_THRESHOLD_MS = 1000;

export function createContentItemTracker(deps: ContentItemTrackerDeps): ContentItemTracker {
  const items = new Map<Element, ContentItem>();
  const enterTimes = new Map<string, number>();
  const extractingIds = new Set<string>();
  const extractingEmotionIds = new Set<string>();
  const clickHandlers = new Map<Element, (ev: Event) => void>();
  let observer: IntersectionObserver | null = null;

  function resolveUrl(element: HTMLElement): string | undefined {
    const anchor = element.querySelector('a[href]');
    return anchor?.getAttribute('href') ?? undefined;
  }

  async function ensureTopics(item: ContentItem): Promise<void> {
    if (item.topics.length > 0) return;
    if (extractingIds.has(item.id)) return;

    extractingIds.add(item.id);
    const topics = await deps.extractTopics(item.text);
    item.topics = topics;
    extractingIds.delete(item.id);
  }

  async function ensureEmotions(item: ContentItem): Promise<void> {
    if (Object.keys(item.emotions).length > 0) return;
    if (extractingEmotionIds.has(item.id)) return;

    extractingEmotionIds.add(item.id);
    try {
      const emotions = await deps.extractEmotions(item.text);
      item.emotions = emotions;
    } catch {
      // Graceful degradation: keep empty emotions on failure
    }
    extractingEmotionIds.delete(item.id);
  }

  async function handleLeaveViewport(item: ContentItem): Promise<void> {
    const enterTime = enterTimes.get(item.id);
    if (enterTime === undefined) return;

    const dwellMs = Date.now() - enterTime;
    enterTimes.delete(item.id);

    await Promise.all([ensureTopics(item), ensureEmotions(item)]);

    if (dwellMs > POSITIVE_THRESHOLD_MS) {
      deps.onPositiveEngagement(item);
    } else if (dwellMs < NEGATIVE_THRESHOLD_MS) {
      deps.onNegativeEngagement(item);
    }
  }

  async function handleClick(item: ContentItem): Promise<void> {
    await Promise.all([ensureTopics(item), ensureEmotions(item)]);
    deps.onPositiveEngagement(item);
  }

  function onIntersection(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      const item = items.get(entry.target);
      if (!item) continue;

      if (entry.isIntersecting) {
        enterTimes.set(item.id, Date.now());
      } else {
        void handleLeaveViewport(item);
      }
    }
  }

  function observe(): void {
    const selector = deps.getContentItemSelector() ?? FALLBACK_SELECTOR;
    const elements = document.querySelectorAll(selector);

    observer = new IntersectionObserver(onIntersection, { threshold: 0.5 });

    let index = 0;
    for (const el of elements) {
      const element = el as HTMLElement;
      const id = element.dataset.id ?? element.getAttribute('data-id') ?? `item-${index}`;
      const rawText = element.textContent?.trim() ?? '';
      const text = rawText.slice(0, 500);

      const item: ContentItem = {
        id,
        element,
        text,
        topics: [],
        emotions: {},
        url: resolveUrl(element),
      };

      items.set(element, item);
      observer.observe(element);

      const handler = () => {
        void handleClick(item);
      };
      element.addEventListener('click', handler);
      clickHandlers.set(element, handler);

      index++;
    }
  }

  function disconnect(): void {
    observer?.disconnect();
    observer = null;

    for (const [element, handler] of clickHandlers) {
      element.removeEventListener('click', handler);
    }
    clickHandlers.clear();
    items.clear();
    enterTimes.clear();
    extractingIds.clear();
    extractingEmotionIds.clear();
  }

  return { observe, disconnect };
}
