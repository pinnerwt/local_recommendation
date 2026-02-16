import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import { parseHTML } from 'linkedom';
import {
  splitIntoParagraphs,
  MAX_PARAGRAPHS,
  MIN_PARAGRAPH_LENGTH,
  MAX_PARAGRAPH_LENGTH,
  type ParagraphSplitterDeps,
} from './paragraph-splitter.ts';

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
  });
}

function makeDeps(overrides: Partial<ParagraphSplitterDeps> = {}): ParagraphSplitterDeps {
  return {
    getContentElement: () => null,
    getStripSelectors: () => [],
    ...overrides,
  };
}

describe('paragraph-splitter', () => {
  describe('constants', () => {
    it('exports MAX_PARAGRAPHS = 15', () => {
      expect(MAX_PARAGRAPHS).toBe(15);
    });

    it('exports MIN_PARAGRAPH_LENGTH = 50', () => {
      expect(MIN_PARAGRAPH_LENGTH).toBe(50);
    });

    it('exports MAX_PARAGRAPH_LENGTH = 1500', () => {
      expect(MAX_PARAGRAPH_LENGTH).toBe(1500);
    });
  });

  describe('splitIntoParagraphs', () => {
    it('returns empty array when content element is null', () => {
      const deps = makeDeps({ getContentElement: () => null });
      const result = splitIntoParagraphs(deps);
      expect(result).toEqual([]);
    });

    it('extracts paragraphs from <p> elements', async () => {
      installDom(`
        <div id="content">
          <p>This is the first paragraph with enough content to pass the minimum length requirement.</p>
          <p>This is the second paragraph with enough content to pass the minimum length requirement.</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(2);
      expect(result.some((p) => p.includes('first paragraph'))).toBe(true);
      expect(result.some((p) => p.includes('second paragraph'))).toBe(true);
    });

    it('extracts list items from <li> elements', async () => {
      installDom(`
        <div id="content">
          <ul>
            <li>First list item with enough content to pass the minimum length requirement.</li>
            <li>Second list item with enough content to pass the minimum length requirement.</li>
          </ul>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(2);
      expect(result.some((p) => p.includes('First list item'))).toBe(true);
      expect(result.some((p) => p.includes('Second list item'))).toBe(true);
    });

    it('extracts mixed content (p, h2, li together)', async () => {
      installDom(`
        <div id="content">
          <p>This is a paragraph with enough content to pass the minimum length requirement.</p>
          <h2>This is a heading with enough content to pass the minimum length requirement.</h2>
          <li>This is a list item with enough content to pass the minimum length requirement.</li>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(3);
    });

    it('filters out paragraphs shorter than MIN_PARAGRAPH_LENGTH', async () => {
      installDom(`
        <div id="content">
          <p>Short</p>
          <p>This is a paragraph with enough content to pass the minimum length requirement.</p>
          <p>Too brief</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('enough content');
    });

    it('truncates paragraphs longer than MAX_PARAGRAPH_LENGTH to 1500 chars', async () => {
      const longText = 'a'.repeat(2000);
      installDom(`
        <div id="content">
          <p>${longText}</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]!.length).toBe(1500);
    });

    it('sorts paragraphs by length descending (prefer substantial content)', async () => {
      installDom(`
        <div id="content">
          <p>Short but still long enough to pass the minimum length requirement here.</p>
          <p>This is a much longer paragraph with significantly more content that should be ranked higher because it contains more substantial information and details about the topic at hand.</p>
          <p>Medium length paragraph with moderate amount of content that is longer than the short one but shorter than the longest paragraph in this collection.</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(3);
      expect(result[0]!.length).toBeGreaterThanOrEqual(result[1]!.length);
      expect(result[1]!.length).toBeGreaterThanOrEqual(result[2]!.length);
    });

    it('caps output at MAX_PARAGRAPHS (15)', async () => {
      const paragraphs = Array.from({ length: 30 }, (_, i) => {
        const text = `Paragraph ${i + 1} with enough content to pass the minimum length requirement and be included in the results.`;
        return `<p>${text}</p>`;
      }).join('');
      installDom(`<div id="content">${paragraphs}</div>`);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBeLessThanOrEqual(15);
    });

    it('falls back to splitting on double newlines when no block elements found', async () => {
      installDom(`
        <div id="content">This is the first paragraph with enough content to pass the minimum length requirement.

This is the second paragraph with enough content to pass the minimum length requirement.

This is the third paragraph with enough content to pass the minimum length requirement.</div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBeGreaterThan(0);
      expect(result.some((p) => p.includes('first paragraph'))).toBe(true);
    });

    it('applies strip selectors to remove nav/sidebar before extraction', async () => {
      installDom(`
        <div id="content">
          <nav>Navigation content that should be removed.</nav>
          <p>This is the main paragraph with enough content to pass the minimum length requirement.</p>
          <aside class="sidebar">Sidebar content that should be removed.</aside>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({
        getContentElement: () => element,
        getStripSelectors: () => ['nav', '.sidebar'],
      });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('main paragraph');
      expect(result[0]).not.toContain('Navigation');
      expect(result[0]).not.toContain('Sidebar');
    });

    it('extracts from blockquote elements', async () => {
      installDom(`
        <div id="content">
          <blockquote>This is a blockquote with enough content to pass the minimum length requirement.</blockquote>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('blockquote');
    });

    it('extracts from heading elements (h1-h6)', async () => {
      installDom(`
        <div id="content">
          <h1>This is a heading with enough content to pass the minimum length requirement.</h1>
          <h3>This is another heading with enough content to pass the minimum length requirement.</h3>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(2);
    });

    it('extracts from table cells (td)', async () => {
      installDom(`
        <div id="content">
          <table>
            <tr>
              <td>This is a table cell with enough content to pass the minimum length requirement.</td>
            </tr>
          </table>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('table cell');
    });

    it('extracts from figcaption elements', async () => {
      installDom(`
        <div id="content">
          <figure>
            <img src="test.jpg" alt="test" />
            <figcaption>This is a figcaption with enough content to pass the minimum length requirement.</figcaption>
          </figure>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('figcaption');
    });

    it('extracts from pre elements', async () => {
      installDom(`
        <div id="content">
          <pre>This is a preformatted text block with enough content to pass the minimum length requirement.</pre>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('preformatted');
    });

    it('extracts from details > summary elements', async () => {
      installDom(`
        <div id="content">
          <details>
            <summary>This is a summary element with enough content to pass the minimum length requirement.</summary>
            <p>Hidden content</p>
          </details>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('summary');
    });

    it('handles empty content element gracefully', async () => {
      installDom(`<div id="content"></div>`);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result).toEqual([]);
    });

    it('handles content with only short paragraphs', async () => {
      installDom(`
        <div id="content">
          <p>Short</p>
          <p>Brief</p>
          <p>Tiny</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result).toEqual([]);
    });

    it('preserves whitespace within paragraphs', async () => {
      installDom(`
        <div id="content">
          <p>This is a paragraph with   multiple   spaces and
          line breaks that should be preserved in the output.</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('paragraph');
    });

    it('handles multiple strip selectors', async () => {
      installDom(`
        <div id="content">
          <nav>Nav content</nav>
          <p>This is the main paragraph with enough content to pass the minimum length requirement.</p>
          <footer>Footer content</footer>
          <aside>Aside content</aside>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({
        getContentElement: () => element,
        getStripSelectors: () => ['nav', 'footer', 'aside'],
      });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]).toContain('main paragraph');
      expect(result[0]).not.toContain('Nav');
      expect(result[0]).not.toContain('Footer');
      expect(result[0]).not.toContain('Aside');
    });

    it('returns sorted results even with single paragraph', async () => {
      installDom(`
        <div id="content">
          <p>This is a single paragraph with enough content to pass the minimum length requirement.</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
    });

    it('handles exactly MAX_PARAGRAPH_LENGTH characters', async () => {
      const exactText = 'a'.repeat(1500);
      installDom(`
        <div id="content">
          <p>${exactText}</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]!.length).toBe(1500);
    });

    it('handles exactly MIN_PARAGRAPH_LENGTH characters', async () => {
      const exactText = 'a'.repeat(50);
      installDom(`
        <div id="content">
          <p>${exactText}</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(1);
      expect(result[0]!.length).toBe(50);
    });

    it('filters out paragraphs with exactly MIN_PARAGRAPH_LENGTH - 1 characters', async () => {
      const shortText = 'a'.repeat(49);
      installDom(`
        <div id="content">
          <p>${shortText}</p>
        </div>
      `);
      const { splitIntoParagraphs: fn } = await import('./paragraph-splitter.ts');
      const element = document.getElementById('content');
      const deps = makeDeps({ getContentElement: () => element });
      const result = fn(deps);
      expect(result.length).toBe(0);
    });
  });
});
