import { createLogger } from '../../infra/logging/logger.ts';

export interface SearchQuery {
  engine: 'google' | 'bing' | 'duckduckgo';
  query: string;
  url: string;
}

const log = createLogger('feature:web-summaries');

function isGoogleSearch(hostname: string, pathname: string): boolean {
  return /(^|\.)google\./.test(hostname) && pathname === '/search';
}

function isBingSearch(hostname: string, pathname: string): boolean {
  return hostname === 'bing.com' || hostname === 'www.bing.com'
    ? pathname === '/search'
    : false;
}

function isDuckDuckGoSearch(hostname: string): boolean {
  return hostname === 'duckduckgo.com' || hostname === 'www.duckduckgo.com';
}

export function detectSearchQuery(url: string): SearchQuery | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch (e) {
    log.error('query detection failed', e);
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;
  const query = parsed.searchParams.get('q')?.trim();

  if (!query) {
    return null;
  }

  if (isGoogleSearch(hostname, pathname)) {
    return { engine: 'google', query, url };
  }

  if (isBingSearch(hostname, pathname)) {
    return { engine: 'bing', query, url };
  }

  if (isDuckDuckGoSearch(hostname) && (pathname === '/' || pathname === '')) {
    return { engine: 'duckduckgo', query, url };
  }

  return null;
}
