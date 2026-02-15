import type { ExtractionPlan } from '../messaging/contracts.ts';

export function extractPrimaryLinks(
  plan?: ExtractionPlan,
): Array<{ url: string; text: string }> {
  const selector = plan?.primaryLinkSelector ?? 'a[href]';
  return [...document.querySelectorAll(selector)]
    .filter((el): el is HTMLAnchorElement => el instanceof HTMLAnchorElement)
    .map((a) => ({
      url: a.href,
      text: (a.textContent ?? '').trim(),
    }))
    .filter((link) => link.url.startsWith('http'));
}
