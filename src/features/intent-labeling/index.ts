import type { FeatureModule } from '../../infra/ui/feature-registry.ts';
import { sendMessage } from '../../infra/messaging/rpc.ts';
import type { ExtractionPlan } from '../../infra/messaging/contracts.ts';
import { getBadgeColor, getBadgeTooltip, type BadgeColor } from './badge-logic.ts';
import { detectLinkHeavyPage } from './page-detector.ts';
import { scoreLinks, type ScoringDeps } from './scoring.ts';


const INTENT_BADGE_ATTR = 'data-intent-badge';

const cache = new Map<string, { score: number; reason: string }>();
const BADGE_HEX_BY_COLOR: Record<BadgeColor, string> = {
  green: '#22c55e',
  yellow: '#eab308',
};

function isMainContentLink(anchor: HTMLAnchorElement): boolean {
  return Boolean(
    anchor.closest('main, article, [role="main"], #content, .content, .main-content'),
  );
}

function createBadgeElement(documentRef: Document, color: string): HTMLSpanElement {
  const badge = documentRef.createElement('span');
  badge.setAttribute(INTENT_BADGE_ATTR, 'true');
  badge.style.cssText =
    `display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-left:4px;vertical-align:middle;cursor:help;`;
  badge.title = '';
  return badge;
}

function toScoringLinks(anchors: HTMLAnchorElement[]): Array<{ url: string; text: string }> {
  return anchors.map((anchor) => ({
    url: anchor.href,
    text: (anchor.textContent ?? '').trim(),
  }));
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

    for (const anchor of anchors) {
      linkElementByUrl.set(anchor.href, anchor);
    }

    const badgeByUrl = new Map<string, HTMLSpanElement>();

    void (async () => {
      const settings = await sendMessage('getSettings');
      const showYellow = settings.showYellowBadges;

      const deps: ScoringDeps = {
        scoreText: async (text) => {
          const result = await sendMessage('scoreTopics', { topics: [text] });
          return result;
        },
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

          const color = getBadgeColor(item.score);
          if (color === null) {
            continue;
          }

          if (color === 'yellow' && !showYellow) {
            continue;
          }

          if (!linkElementByUrl.has(item.url)) {
            continue;
          }

          let badge = badgeByUrl.get(item.url);
          if (!badge) {
            const anchor = linkElementByUrl.get(item.url);
            if (!anchor) continue;
            badge = createBadgeElement(document, BADGE_HEX_BY_COLOR[color]);
            badgeByUrl.set(item.url, badge);
            anchor.parentNode?.insertBefore(badge, anchor.nextSibling);
          } else {
            badge.style.background = BADGE_HEX_BY_COLOR[color];
          }

          badge.title = getBadgeTooltip(item.score);
        }
      });
    })();
  },
  unmount: () => {
    const badges = document.querySelectorAll(`[${INTENT_BADGE_ATTR}]`);
    for (const badge of badges) {
      badge.remove();
    }
    cache.clear();
  },
};

export default intentLabelingModule;
