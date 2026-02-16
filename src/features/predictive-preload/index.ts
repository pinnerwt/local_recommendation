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

  const title = document.createElement('div');
  title.setAttribute('data-role', 'up-next-title');
  title.style.cssText =
    'font-size: 14px; font-weight: 700; color: #13233a; margin-bottom: 6px;';

  const summary = document.createElement('div');
  summary.setAttribute('data-role', 'up-next-summary');
  summary.style.cssText =
    'font-size: 12px; line-height: 1.35; color: #31435f; margin-bottom: 8px;';

  const actions = document.createElement('div');
  actions.style.cssText =
    'display: flex; align-items: center; justify-content: space-between; gap: 10px;';

  const navigateButton = document.createElement('button');
  navigateButton.textContent = 'Open Up Next';
  navigateButton.type = 'button';
  navigateButton.style.cssText =
    'border: none; border-radius: 8px; padding: 6px 10px; cursor: pointer; background: #1f4f8c; color: #ffffff; font-size: 12px; font-weight: 600;';
  navigateButton.addEventListener('click', () => {
    controller?.navigate();
  });

  const dismissButton = document.createElement('button');
  dismissButton.textContent = 'x';
  dismissButton.type = 'button';
  dismissButton.setAttribute('aria-label', 'Dismiss up next bubble');
  dismissButton.style.cssText =
    'border: none; background: transparent; color: #3f4f63; font-size: 14px; font-weight: 700; cursor: pointer;';
  dismissButton.addEventListener('click', () => {
    controller?.dismiss();
    renderBubble(bubble);
  });

  actions.appendChild(navigateButton);
  actions.appendChild(dismissButton);
  bubble.appendChild(title);
  bubble.appendChild(summary);
  bubble.appendChild(actions);
  container.appendChild(bubble);

  return bubble;
}

function renderBubble(element: HTMLDivElement): void {
  if (!controller) {
    return;
  }

  const state = controller.getState();
  const title = element.querySelector('[data-role="up-next-title"]');
  const summary = element.querySelector('[data-role="up-next-summary"]');

  if (!state.visible || !state.prediction || !state.summary) {
    element.style.display = 'none';
    if (title) title.textContent = '';
    if (summary) summary.textContent = '';
    return;
  }

  element.style.display = 'block';
  if (title) title.textContent = state.prediction.title;
  if (summary) summary.textContent = state.summary;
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

    const topPrediction = predictions[0];
    const topSummary = summaries[0];
    if (!topPrediction || !topSummary) {
      return;
    }

    controller.show(topPrediction, topSummary.summary);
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
        const state = controller?.getState();
        if (state?.prediction) {
          void sendMessage('bufferEngagementEvent', {
            type: 'positive',
            topics: topicExtractor?.extractCandidates().slice(0, 5) ?? [],
            url: state.prediction.url,
          });
        }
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
