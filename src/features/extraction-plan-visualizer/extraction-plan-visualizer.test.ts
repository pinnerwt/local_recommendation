import '../../test-utils/setup.ts';
import { beforeEach, describe, expect, it } from 'bun:test';
import { parseHTML } from 'linkedom';
import type { ExtractionPlan } from '../../infra/messaging/contracts.ts';
import { activateOverlays, deactivateOverlays, isVisualizerActive } from './index.ts';

function installDom(html: string): Document {
  const { document, window, HTMLAnchorElement } = parseHTML(html);
  globalThis.document = document as unknown as Document;
  globalThis.window = window as unknown as Window & typeof globalThis;
  globalThis.HTMLAnchorElement = HTMLAnchorElement as unknown as typeof globalThis.HTMLAnchorElement;
  return document as unknown as Document;
}

function makePlan(overrides: Partial<ExtractionPlan> = {}): ExtractionPlan {
  return {
    version: 1,
    domain: 'example.com',
    selectors: {},
    transforms: [],
    contentSelector: '',
    stripSelectors: [],
    primaryLinkSelector: '',
    ...overrides,
  };
}

describe('extraction-plan-visualizer', () => {
  beforeEach(() => {
    installDom(`<!DOCTYPE html><html><body>
      <a class="main-link" href="/page">Link</a>
      <article class="content">Content</article>
      <div class="sidebar">Sidebar</div>
      <nav class="nav">Nav</nav>
    </body></html>`);
    deactivateOverlays();
  });

  it('highlights primaryLinkSelector matches with blue outline', () => {
    const plan = makePlan({ primaryLinkSelector: 'a.main-link' });

    activateOverlays(plan);

    const el = document.querySelector('a.main-link') as HTMLElement;
    expect(el.style.outline).toBe('2px dashed #3b82f6');
    expect(el.getAttribute('data-plan-visualizer')).toBe('primaryLinkSelector');
  });

  it('highlights contentSelector in green', () => {
    const plan = makePlan({ contentSelector: 'article.content' });

    activateOverlays(plan);

    const el = document.querySelector('article.content') as HTMLElement;
    expect(el.style.outline).toBe('2px dashed #22c55e');
    expect(el.getAttribute('data-plan-visualizer')).toBe('contentSelector');
  });

  it('highlights stripSelectors in red', () => {
    const plan = makePlan({ stripSelectors: ['div.sidebar', 'nav.nav'] });

    activateOverlays(plan);

    const sidebar = document.querySelector('div.sidebar') as HTMLElement;
    const nav = document.querySelector('nav.nav') as HTMLElement;
    expect(sidebar.style.outline).toBe('2px dashed #ef4444');
    expect(nav.style.outline).toBe('2px dashed #ef4444');
    expect(sidebar.getAttribute('data-plan-visualizer')).toBe('stripSelector');
  });

  it('highlights named selectors in purple', () => {
    const plan = makePlan({ selectors: { title: 'article.content' } });

    activateOverlays(plan);

    const el = document.querySelector('article.content') as HTMLElement;
    expect(el.style.outline).toBe('2px dashed #8b5cf6');
    expect(el.getAttribute('data-plan-visualizer')).toBe('title');
  });

  it('deactivateOverlays removes all outlines and labels', () => {
    const plan = makePlan({
      primaryLinkSelector: 'a.main-link',
      contentSelector: 'article.content',
      stripSelectors: ['div.sidebar'],
    });

    activateOverlays(plan);
    expect(document.querySelectorAll('[data-plan-visualizer]').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('[data-plan-visualizer-label]').length).toBeGreaterThan(0);

    deactivateOverlays();

    expect(document.querySelectorAll('[data-plan-visualizer]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-plan-visualizer-label]')).toHaveLength(0);
    expect(isVisualizerActive()).toBe(false);

    const el = document.querySelector('a.main-link') as HTMLElement;
    expect(el.style.outline).toBe('');
  });

  it('activateOverlays with no plan shows notice message', () => {
    activateOverlays();

    const labels = document.querySelectorAll('[data-plan-visualizer-label]');
    expect(labels).toHaveLength(1);
    expect((labels[0] as HTMLElement).textContent).toContain('No extraction plan');
    expect(isVisualizerActive()).toBe(true);
  });

  it('invalid selector in plan does not throw', () => {
    const plan = makePlan({ stripSelectors: ['[[[invalid'] });

    expect(() => activateOverlays(plan)).not.toThrow();
  });
});
