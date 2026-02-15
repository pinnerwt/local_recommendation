import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import { parseHTML } from 'linkedom';
import type { ExtractionPlan } from '../messaging/contracts.ts';

function installDom(bodyHtml: string): void {
  const { window } = parseHTML(
    `<!doctype html><html><body>${bodyHtml}</body></html>`,
  );
  Object.assign(globalThis, {
    window,
    document: window.document,
    Node: window.Node,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    HTMLAnchorElement: window.HTMLAnchorElement,
  });
}

function makePlan(overrides: Partial<ExtractionPlan> = {}): ExtractionPlan {
  return {
    version: 1,
    domain: 'example.com',
    selectors: { title: '.title' },
    transforms: [],
    contentSelector: 'body',
    stripSelectors: [],
    primaryLinkSelector: '.story > a',
    ...overrides,
  };
}

describe('extractPrimaryLinks', () => {
  let extractPrimaryLinks: typeof import('./link-extractor.ts').extractPrimaryLinks;

  // Dynamic import so module sees the global DOM
  const loadModule = async () => {
    ({ extractPrimaryLinks } = await import('./link-extractor.ts'));
  };

  it('uses primaryLinkSelector from plan when provided', async () => {
    installDom(`
      <div class="story"><a href="https://alpha.dev">Alpha</a></div>
      <div class="story"><a href="https://beta.dev">Beta</a></div>
      <nav><a href="https://nav.dev">Nav Link</a></nav>
    `);
    await loadModule();

    const result = extractPrimaryLinks(makePlan());
    expect(result).toEqual([
      { url: 'https://alpha.dev', text: 'Alpha' },
      { url: 'https://beta.dev', text: 'Beta' },
    ]);
  });

  it('falls back to a[href] when no plan is provided', async () => {
    installDom(`
      <a href="https://one.dev">One</a>
      <a href="https://two.dev">Two</a>
    `);
    await loadModule();

    const result = extractPrimaryLinks();
    expect(result).toEqual([
      { url: 'https://one.dev', text: 'One' },
      { url: 'https://two.dev', text: 'Two' },
    ]);
  });

  it('falls back to a[href] when plan is undefined', async () => {
    installDom(`
      <a href="https://x.dev">X</a>
    `);
    await loadModule();

    const result = extractPrimaryLinks(undefined);
    expect(result).toEqual([{ url: 'https://x.dev', text: 'X' }]);
  });

  it('filters to HTTP/HTTPS only', async () => {
    installDom(`
      <a href="https://valid.dev">Valid</a>
      <a href="javascript:void(0)">JS</a>
      <a href="mailto:a@b.com">Mail</a>
      <a href="ftp://files.dev">FTP</a>
      <a href="http://plain.dev">Plain</a>
    `);
    await loadModule();

    const result = extractPrimaryLinks();
    const urls = result.map((link) => link.url);
    expect(urls).toContain('https://valid.dev');
    expect(urls).toContain('http://plain.dev');
    expect(urls).not.toContain('javascript:void(0)');
    expect(urls).not.toContain('mailto:a@b.com');
    expect(urls).not.toContain('ftp://files.dev');
  });

  it('trims textContent', async () => {
    installDom(`
      <a href="https://space.dev">  Padded Text  </a>
    `);
    await loadModule();

    const result = extractPrimaryLinks();
    expect(result[0]?.text).toBe('Padded Text');
  });

  it('returns empty array when selector matches no elements', async () => {
    installDom(`
      <p>No links here</p>
    `);
    await loadModule();

    const result = extractPrimaryLinks(makePlan({ primaryLinkSelector: '.nonexistent > a' }));
    expect(result).toEqual([]);
  });

  it('returns empty array when page has no links at all', async () => {
    installDom(`<p>No links</p>`);
    await loadModule();

    const result = extractPrimaryLinks();
    expect(result).toEqual([]);
  });
});
