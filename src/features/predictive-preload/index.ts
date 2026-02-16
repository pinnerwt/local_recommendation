import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import type { ExtractionPlan, UserSignal } from '../../infra/messaging/contracts.ts';
import { createLogger } from '../../infra/logging/logger.ts';
import { extractJsonFromLlm } from '../../infra/llm/extract-json.ts';
import { extractPrimaryLinks } from '../../infra/extraction/link-extractor.ts';
import {
  Predictor,
  type PredictionContext,
} from './predictor.ts';
import {
  PreSummarizer,
  type PreSummary,
} from './pre-summarizer.ts';
import {
  createUpNextBubbleController,
  type UpNextBubbleController,
  type BubbleItem,
} from './up-next-bubble.ts';
import { createContentItemTracker, type ContentItemTracker } from '../../infra/engagement/content-item-tracker.ts';
import { createEmbeddingPageTopicExtractor, type EmbeddingPageTopicExtractor } from './page-topic-extractor.ts';

const BUBBLE_ATTR = 'data-predictive-preload-bubble';
const log = createLogger('feature:predictive-preload');

let bubbleElement: HTMLDivElement | null = null;
let controller: UpNextBubbleController | null = null;
let predictor: Predictor | null = null;
let preSummarizer: PreSummarizer | null = null;
let activePlan: ExtractionPlan | undefined;
let contentTracker: ContentItemTracker | null = null;
let topicExtractor: EmbeddingPageTopicExtractor | null = null;
const summaryCache = new Map<string, PreSummary>();

function toDomain(url: string): string {
  try {
    return new URL(url).hostname;
  } catch (e) {
    log.error('failed to parse domain URL', e);
    return '';
  }
}

async function getPageTopics(): Promise<string[]> {
  if (!topicExtractor) return [];
  const embedded = await topicExtractor.extractTopics();
  if (embedded.length > 0) return embedded;
  return topicExtractor.extractCandidates().slice(0, 5);
}

function createBubbleElement(container: HTMLElement): HTMLDivElement {
  const bubble = document.createElement('div');
  bubble.setAttribute(BUBBLE_ATTR, 'true');
  bubble.style.cssText = [
    'position: fixed',
    'right: 16px',
    'bottom: 16px',
    'width: 320px',
    'padding: 12px 14px',
    'border-radius: 12px',
    'border: 1px solid rgba(36, 54, 81, 0.2)',
    'background: linear-gradient(160deg, #fffaf3 0%, #f5f9ff 100%)',
    'box-shadow: 0 12px 28px rgba(15, 23, 42, 0.18)',
    'font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    'z-index: 2147483647',
    'display: none',
  ].join(';');

  const header = document.createElement('div');
  header.style.cssText = 'font-size: 11px; font-weight: 600; color: #7a8ba3; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;';
  header.textContent = 'Up Next';

  const itemsContainer = document.createElement('div');
  itemsContainer.setAttribute('data-role', 'up-next-items');

  bubble.appendChild(header);
  bubble.appendChild(itemsContainer);
  container.appendChild(bubble);

  return bubble;
}

function renderBubble(element: HTMLDivElement): void {
  if (!controller) return;

  const state = controller.getState();
  const itemsContainer = element.querySelector('[data-role="up-next-items"]');
  if (!itemsContainer) return;

  if (!state.visible || state.items.length === 0) {
    element.style.display = 'none';
    itemsContainer.innerHTML = '';
    return;
  }

  itemsContainer.innerHTML = '';

  state.items.forEach((item, index) => {
    const itemEl = document.createElement('div');
    itemEl.setAttribute('data-role', 'up-next-item');
    itemEl.style.cssText = index < state.items.length - 1
      ? 'padding: 8px 0; border-bottom: 1px solid rgba(36, 54, 81, 0.1);'
      : 'padding: 8px 0;';

    const title = document.createElement('div');
    title.setAttribute('data-role', 'item-title');
    title.style.cssText = 'font-size: 14px; font-weight: 700; color: #13233a; margin-bottom: 4px;';
    title.textContent = item.prediction.title;

    const actions = document.createElement('div');
    actions.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 10px;';

    const openBtn = document.createElement('button');
    openBtn.setAttribute('data-role', 'item-open');
    openBtn.textContent = 'Open';
    openBtn.type = 'button';
    openBtn.style.cssText = 'border: none; border-radius: 8px; padding: 6px 10px; cursor: pointer; background: #1f4f8c; color: #ffffff; font-size: 12px; font-weight: 600;';
    openBtn.addEventListener('click', () => {
      controller?.navigate(item.prediction.url);
    });

    const dismissBtn = document.createElement('button');
    dismissBtn.setAttribute('data-role', 'item-dismiss');
    dismissBtn.textContent = '\u00d7';
    dismissBtn.type = 'button';
    dismissBtn.setAttribute('aria-label', `Dismiss ${item.prediction.title}`);
    dismissBtn.style.cssText = 'border: none; background: transparent; color: #3f4f63; font-size: 14px; font-weight: 700; cursor: pointer;';
    dismissBtn.addEventListener('click', () => {
      controller?.dismiss(item.prediction.url);
      renderBubble(element);
    });

    actions.appendChild(openBtn);
    actions.appendChild(dismissBtn);
    itemEl.appendChild(title);
    if (item.summary) {
      const summary = document.createElement('div');
      summary.setAttribute('data-role', 'item-summary');
      summary.style.cssText = 'font-size: 12px; line-height: 1.35; color: #31435f; margin-bottom: 6px;';
      summary.textContent = item.summary;
      itemEl.appendChild(summary);
    }
    itemEl.appendChild(actions);
    itemsContainer.appendChild(itemEl);
  });

  element.style.display = 'block';
}

async function initialize(): Promise<void> {
  if (!predictor || !preSummarizer || !controller || !bubbleElement) {
    return;
  }

  try {
    let topicPreferences: Record<string, number> | undefined;
    try {
      topicPreferences = await sendMessage('getTopicPreferences') as Record<string, number>;
    } catch (e) {
      log.error('failed to fetch topic preferences, proceeding without', e);
    }

    const context: PredictionContext = {
      currentUrl: window.location.href,
      currentTitle: document.title,
      outgoingLinks: extractPrimaryLinks(activePlan),
      pageTopics: await getPageTopics(),
      topicPreferences,
    };

    const predictions = await predictor.predict(context);
    if (predictions.length === 0) {
      return;
    }

    const summaries = await preSummarizer.preSummarize(predictions);
    if (summaries.length === 0) {
      return;
    }

    const summaryMap = new Map(summaries.map((s) => [s.url, s]));
    const items: BubbleItem[] = predictions
      .filter((p) => summaryMap.has(p.url))
      .map((p) => ({ prediction: p, summary: summaryMap.get(p.url)!.summary }));

    if (items.length === 0) {
      return;
    }

    controller.show(items);
    renderBubble(bubbleElement);
  } catch (e) {
    log.error('initialize failed', e);
  }
}

const predictivePreloadModule: FeatureModule = {
  id: 'predictive-preload',
  shouldActivate: () => true,
  mount: (container, plan) => {
    if (bubbleElement) {
      return;
    }
    activePlan = plan;

    controller = createUpNextBubbleController({
      onNavigate: (url) => {
        void sendMessage('openBackgroundTab', { url });
        void sendMessage('bufferEngagementEvent', {
          type: 'positive',
          topics: topicExtractor?.extractCandidates().slice(0, 5) ?? [],
          url,
        });
      },
      onDismiss: (prediction) => {
        const signal: UserSignal = {
          type: 'bounce',
          url: prediction.url,
          domain: toDomain(prediction.url),
          value: -1,
          timestamp: Date.now(),
        };
        void sendMessage('reportSignal', signal);
        if (bubbleElement) renderBubble(bubbleElement);
      },
    });

    bubbleElement = createBubbleElement(container);
    renderBubble(bubbleElement);

    predictor = new Predictor({
      llmPredict: async (context) => {
        const response = await sendMessage('requestCompletion', {
          messages: [
            {
              role: 'system',
              content:
                'You are a browsing prediction engine. Given the current page context and user topic preferences, predict 1-3 pages the user is likely to visit next. Prefer topics the user has shown interest in. Return JSON: [{url, title, confidence}] where confidence is a relevance score from -1 (user dislikes this topic) to 1 (highly relevant).',
            },
            {
              role: 'user',
              content: JSON.stringify({
                url: context.currentUrl,
                title: context.currentTitle,
                links: context.outgoingLinks.slice(0, 20),
                topics: context.pageTopics,
                topicPreferences: context.topicPreferences,
              }),
            },
          ],
          featureId: 'predictive-preload',
        });

        try {
          const parsed = JSON.parse(extractJsonFromLlm(response)) as unknown;
          if (!Array.isArray(parsed)) {
            return [];
          }
          return parsed.flatMap((item) => {
            if (
              typeof item === 'object' &&
              item !== null &&
              'url' in item &&
              'title' in item &&
              'confidence' in item &&
              typeof item.url === 'string' &&
              typeof item.title === 'string' &&
              typeof item.confidence === 'number'
            ) {
              return [{ url: item.url, title: item.title, confidence: item.confidence }];
            }
            return [];
          });
        } catch (e) {
          log.error('failed to parse LLM prediction response', e);
          return [];
        }
      },
    });

    preSummarizer = new PreSummarizer({
      fetchAndExtract: async (url) => {
        try {
          const result = await sendMessage('fetchPageViaTab', { url }) as { content: string } | null;
          if (result?.content) return result.content;
        } catch (e) {
          log.error('fetchPageViaTab failed, falling back to URL-based summary', e);
        }
        return url;
      },
      llmSummarize: async (content, _url) => {
        if (content.length < 20) return content;
        return sendMessage('requestCompletion', {
          messages: [
            { role: 'system', content: 'Summarize this web page content in 2-3 concise sentences.' },
            { role: 'user', content: content.slice(0, 4000) },
          ],
          featureId: 'predictive-preload',
        });
      },
      cacheGet: async (url) => summaryCache.get(url),
      cachePut: async (summary) => {
        summaryCache.set(summary.url, summary);
      },
    });

    topicExtractor = createEmbeddingPageTopicExtractor({
      getTextContent: () => {
        const selector = activePlan?.contentSelector;
        if (selector) {
          const container = document.querySelector(selector);
          if (container) {
            const clone = container.cloneNode(true) as HTMLElement;
            for (const strip of activePlan?.stripSelectors ?? []) {
              clone.querySelectorAll(strip).forEach((el) => el.remove());
            }
            return clone.textContent ?? '';
          }
        }
        return document.body?.textContent ?? '';
      },
      getContentSelector: () => activePlan?.contentSelector ?? null,
      getStripSelectors: () => activePlan?.stripSelectors ?? [],
      embed: async (texts: string[]) => {
        return sendMessage('embedTexts', { texts });
      },
    });

    void initialize();

    contentTracker = createContentItemTracker({
      extractTopics: async (text) => {
        try {
          const response = await sendMessage('requestCompletion', {
            messages: [
              { role: 'system', content: 'Extract 3-5 semantic topic tags from this text. Return JSON array of strings.' },
              { role: 'user', content: text.slice(0, 1000) },
            ],
            featureId: 'predictive-preload',
          });
          const parsed = JSON.parse(extractJsonFromLlm(response));
          return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : [];
        } catch {
          return [];
        }
      },
      onPositiveEngagement: (item) => {
        if (item.topics.length > 0) {
          void sendMessage('bufferEngagementEvent', {
            type: 'positive',
            topics: item.topics,
            url: item.url ?? window.location.href,
          });
        }
      },
      onNegativeEngagement: (item) => {
        if (item.topics.length > 0) {
          void sendMessage('bufferEngagementEvent', {
            type: 'negative',
            topics: item.topics,
            url: item.url ?? window.location.href,
          });
        }
      },
      getContentItemSelector: () => activePlan?.primaryLinkSelector ?? null,
    });
    contentTracker.observe();
  },
  unmount: () => {
    contentTracker?.disconnect();
    contentTracker = null;
    topicExtractor = null;
    bubbleElement?.remove();
    bubbleElement = null;
    controller = null;
    predictor = null;
    preSummarizer = null;
    activePlan = undefined;
    summaryCache.clear();
  },
};

export default predictivePreloadModule;
