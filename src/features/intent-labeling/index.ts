import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import type { ExtractionPlan } from '../../infra/messaging/contracts.ts';
import { getBadgeColor, getBadgeTooltip, type BadgeColor } from './badge-logic.ts';
import { detectLinkHeavyPage } from './page-detector.ts';
import { scoreLinks, type ScoringDeps } from './scoring.ts';
import { extractJsonFromLlm } from '../../infra/llm/extract-json.ts';

const INTENT_BADGE_ATTR = 'data-intent-badge';

const cache = new Map<string, { score: number; reason: string }>();
let cachedTopics: string[] | null = null;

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

const BADGE_HEX_BY_COLOR: Record<BadgeColor, string> = {
  green: '#22c55e',
  yellow: '#eab308',
  red: '#ef4444',
  grey: '#9ca3af',
};

function isMainContentLink(anchor: HTMLAnchorElement): boolean {
  return Boolean(
    anchor.closest('main, article, [role="main"], #content, .content, .main-content'),
  );
}

function createBadgeElement(documentRef: Document): HTMLSpanElement {
  const badge = documentRef.createElement('span');
  badge.setAttribute(INTENT_BADGE_ATTR, 'true');
  badge.style.cssText =
    'display:inline-block;width:8px;height:8px;border-radius:50%;background:#9ca3af;margin-left:4px;vertical-align:middle;cursor:help;';
  badge.title = 'Analyzing relevance...';
  return badge;
}

function toScoringLinks(anchors: HTMLAnchorElement[]): Array<{ url: string; text: string }> {
  return anchors.map((anchor) => ({
    url: anchor.href,
    text: (anchor.textContent ?? '').trim(),
  }));
}

function extractTopicsFromText(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));

  const frequencies = new Map<string, number>();
  for (const token of tokens) {
    frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
  }

  return [...frequencies.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([token]) => token);
}

async function generateReasons(
  links: Array<{ url: string; text: string; score: number }>,
): Promise<Array<{ url: string; reason: string }>> {
  if (!cachedTopics) {
    cachedTopics = extractTopicsFromText(document.body?.textContent ?? '');
  }

  const topicContext =
    cachedTopics.length > 0
      ? `Generate a brief relevance reason for each link relative to: ${cachedTopics.join(', ')}.`
      : "Generate a brief relevance reason for each link relative to the page content.";

  const response = await sendMessage('requestCompletion', {
    messages: [
      {
        role: 'system',
        content: `${topicContext} Return a JSON array where each element has {url, reason}.`,
      },
      {
        role: 'user',
        content: JSON.stringify(links.map((l) => ({ url: l.url, text: l.text, score: l.score }))),
      },
    ],
    featureId: 'intent-labeling',
  });

  const parsed = JSON.parse(extractJsonFromLlm(response)) as unknown;
  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed.flatMap((item) => {
    if (
      typeof item === 'object' &&
      item !== null &&
      'url' in item &&
      'reason' in item &&
      typeof item.url === 'string' &&
      typeof item.reason === 'string'
    ) {
      return [{ url: item.url, reason: item.reason }];
    }
    return [];
  });
}

const intentLabelingModule: FeatureModule = {
  id: 'intent-labeling',
  shouldActivate: () => true,
  mount: (_container, plan?: ExtractionPlan) => {
    let anchors: HTMLAnchorElement[];
    if (plan?.primaryLinkSelector) {
      anchors = Array.from(document.querySelectorAll(plan.primaryLinkSelector)).filter(
        (el): el is HTMLAnchorElement => el instanceof HTMLAnchorElement,
      );
    } else {
      anchors = Array.from(document.querySelectorAll('a[href]')).filter((anchor) =>
        isMainContentLink(anchor as HTMLAnchorElement),
      ) as HTMLAnchorElement[];
    }

    const isLinkHeavy = detectLinkHeavyPage({
      getMainContentLinks: () =>
        anchors.map((anchor) => ({
          url: anchor.href,
          text: (anchor.textContent ?? '').trim(),
          selector: '',
        })),
    });

    if (!isLinkHeavy) {
      return;
    }

    const links = toScoringLinks(anchors);
    const linkElementByUrl = new Map<string, HTMLElement>();
    const badgeByUrl = new Map<string, HTMLSpanElement>();

    for (const anchor of anchors) {
      linkElementByUrl.set(anchor.href, anchor);
      const badge = createBadgeElement(document);
      badgeByUrl.set(anchor.href, badge);
      anchor.parentNode?.insertBefore(badge, anchor.nextSibling);
    }

    const deps: ScoringDeps = {
      scoreText: async (text) => {
        const result = await sendMessage('scoreTopics', { topics: [text] });
        return result;
      },
      generateReasons,
      cacheGet: async (url) => cache.get(url),
      cachePut: async (url, score, reason) => {
        cache.set(url, { score, reason });
      },
    };

    void scoreLinks(links, deps, { batchSize: 15 }, (progress) => {
      for (const item of progress.items) {
        if (item.score === null) {
          continue;
        }

        if (!linkElementByUrl.has(item.url)) {
          continue;
        }

        const badge = badgeByUrl.get(item.url);
        if (!badge) {
          continue;
        }

        badge.style.background = BADGE_HEX_BY_COLOR[getBadgeColor(item.score)];
        badge.title = getBadgeTooltip(item.score, item.reason);
      }
    });
  },
  unmount: () => {
    const badges = document.querySelectorAll(`[${INTENT_BADGE_ATTR}]`);
    for (const badge of badges) {
      badge.remove();
    }
    cache.clear();
    cachedTopics = null;
  },
};

export default intentLabelingModule;
