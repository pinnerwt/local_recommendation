import { createLogger } from '../../infra/logging/logger.ts';

export interface DetectedInput {
  element: string;
  platform: string;
  threadContext: string;
}

const log = createLogger('feature:auto-interactions');

const PLATFORM_SELECTORS: Record<string, string[]> = {
  github: ['textarea[name="comment[body]"]', 'textarea.js-comment-field'],
  linkedin: [
    'div.comments-comment-box__editor[contenteditable="true"]',
    'div[role="textbox"][contenteditable="true"]',
  ],
  generic: ['textarea', '[contenteditable="true"]'],
};

export function detectPlatform(url: string): string | null {
  let hostname: string;

  try {
    hostname = new URL(url).hostname;
  } catch (e) {
    log.error('reply detection failed', e);
    return null;
  }

  if (hostname.includes('github.com')) {
    return 'github';
  }

  if (hostname.includes('linkedin.com')) {
    return 'linkedin';
  }

  return null;
}

export function detectCommentInputs(url: string): DetectedInput[] {
  const platform = detectPlatform(url);
  if (!platform) {
    return [];
  }

  const selectors = PLATFORM_SELECTORS[platform] ?? [];
  return selectors.map((selector) => ({
    element: selector,
    platform,
    threadContext: '',
  }));
}
