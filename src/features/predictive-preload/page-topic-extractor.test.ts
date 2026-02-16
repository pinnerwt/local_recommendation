import '../../test-utils/setup.ts';
import { describe, it, expect } from 'bun:test';
import { parseHTML } from 'linkedom';
import {
  createEmbeddingPageTopicExtractor,
  type EmbeddingPageTopicExtractorDeps,
} from './page-topic-extractor.ts';

const LONG_TEXT = 'This paragraph has enough content to pass the minimum length requirement for paragraph splitting.';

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

function makeDeps(
  overrides: Partial<EmbeddingPageTopicExtractorDeps> = {},
): EmbeddingPageTopicExtractorDeps {
  return {
    getContentElement: () => null,
    getStripSelectors: () => [],
    embed: async (texts) => texts.map(() => [0.5, 0.5, 0.5]),
    ...overrides,
  };
}

function makeEmbeddingVector(seed: number): number[] {
  const vec = new Array(384).fill(0);
  const startIdx = (seed * 7) % 384;
  vec[startIdx] = 1;
  vec[(startIdx + 1) % 384] = Math.sin(seed);
  vec[(startIdx + 2) % 384] = Math.cos(seed);
  const norm = Math.sqrt(vec.reduce((sum: number, v: number) => sum + v * v, 0));
  for (let i = 0; i < 384; i++) {
    vec[i] /= norm;
  }
  return vec;
}

describe('extractParagraphs', () => {
  it('returns empty array when content element is null', () => {
    const deps = makeDeps({ getContentElement: () => null });
    const extractor = createEmbeddingPageTopicExtractor(deps);

    expect(extractor.extractParagraphs()).toEqual([]);
  });

  it('returns paragraphs from DOM block elements', async () => {
    installDom(`<div id="content"><p>${LONG_TEXT}</p></div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({ getContentElement: () => element });
    const extractor = fn(deps);

    const result = extractor.extractParagraphs();

    expect(result.length).toBe(1);
    expect(result[0]).toContain('paragraph');
  });

  it('does not apply stopword filtering or frequency scoring', async () => {
    installDom(`<div id="content"><p>The quick brown fox which would have about your productivity tools and this is a long enough paragraph for testing.</p></div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({ getContentElement: () => element });
    const extractor = fn(deps);

    const result = extractor.extractParagraphs();

    expect(result.length).toBe(1);
    expect(result[0]).toContain('The quick brown fox');
    expect(result[0]).toContain('which');
    expect(result[0]).toContain('would');
  });

  it('respects strip selectors', async () => {
    installDom(`
      <div id="content">
        <nav>Navigation should be stripped from output entirely.</nav>
        <p>${LONG_TEXT}</p>
      </div>
    `);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({
      getContentElement: () => element,
      getStripSelectors: () => ['nav'],
    });
    const extractor = fn(deps);

    const result = extractor.extractParagraphs();

    expect(result.length).toBe(1);
    expect(result[0]).not.toContain('Navigation');
  });

  it('returns empty array for empty content element', async () => {
    installDom(`<div id="content"></div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({ getContentElement: () => element });
    const extractor = fn(deps);

    expect(extractor.extractParagraphs()).toEqual([]);
  });
});

describe('embedParagraphs', () => {
  it('returns empty array when no paragraphs', async () => {
    const deps = makeDeps({ getContentElement: () => null });
    const extractor = createEmbeddingPageTopicExtractor(deps);

    const result = await extractor.embedParagraphs();

    expect(result).toEqual([]);
  });

  it('embeds paragraphs and returns text+embedding pairs', async () => {
    installDom(`<div id="content"><p>${LONG_TEXT}</p></div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const embedding = makeEmbeddingVector(1);
    const deps = makeDeps({
      getContentElement: () => element,
      embed: async () => [embedding],
    });
    const extractor = fn(deps);

    const result = await extractor.embedParagraphs();

    expect(result.length).toBe(1);
    expect(result[0]!.text).toContain('paragraph');
    expect(result[0]!.embedding).toEqual(embedding);
  });

  it('calls embed with all paragraphs in a single batch', async () => {
    installDom(`
      <div id="content">
        <p>${LONG_TEXT}</p>
        <p>Another paragraph with sufficient length to pass the minimum paragraph length requirement.</p>
      </div>
    `);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    let embedCallCount = 0;
    const deps = makeDeps({
      getContentElement: () => element,
      embed: async (texts) => {
        embedCallCount++;
        return texts.map(() => makeEmbeddingVector(0));
      },
    });
    const extractor = fn(deps);

    const result = await extractor.embedParagraphs();

    expect(embedCallCount).toBe(1);
    expect(result.length).toBe(2);
  });
});

describe('extractParagraphClusters', () => {
  it('returns empty array when no paragraphs', async () => {
    const deps = makeDeps({ getContentElement: () => null });
    const extractor = createEmbeddingPageTopicExtractor(deps);

    const result = await extractor.extractParagraphClusters();

    expect(result).toEqual([]);
  });

  it('clusters similar paragraphs together', async () => {
    installDom(`
      <div id="content">
        <p>Machine learning transforms data analysis and provides powerful insights for business decisions.</p>
        <p>Deep learning algorithms analyze complex datasets to extract meaningful patterns and relationships.</p>
        <p>Cooking recipes from around the world showcase diverse culinary traditions and cultural heritage.</p>
      </div>
    `);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({
      getContentElement: () => element,
      embed: async (texts) =>
        texts.map((t) =>
          t.includes('learning') || t.includes('algorithms')
            ? makeEmbeddingVector(1)
            : makeEmbeddingVector(100),
        ),
    });
    const extractor = fn(deps);

    const clusters = await extractor.extractParagraphClusters();

    expect(clusters.length).toBeLessThan(3);
    expect(clusters.length).toBeGreaterThan(0);
  });

  it('returns clusters with label and embedding fields', async () => {
    installDom(`<div id="content"><p>${LONG_TEXT}</p></div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const embedding = makeEmbeddingVector(42);
    const deps = makeDeps({
      getContentElement: () => element,
      embed: async () => [embedding],
    });
    const extractor = fn(deps);

    const clusters = await extractor.extractParagraphClusters();

    expect(clusters.length).toBe(1);
    expect(typeof clusters[0]!.label).toBe('string');
    expect(clusters[0]!.embedding).toEqual(embedding);
  });

  it('caps output at 5 clusters', async () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) =>
      `<p>Unique paragraph number ${i} with distinct content that is long enough to pass the minimum paragraph length filter.</p>`,
    ).join('');
    installDom(`<div id="content">${paragraphs}</div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({
      getContentElement: () => element,
      embed: async (texts) => texts.map((_, i) => makeEmbeddingVector(i * 100)),
    });
    const extractor = fn(deps);

    const clusters = await extractor.extractParagraphClusters();

    expect(clusters.length).toBeLessThanOrEqual(5);
  });

  it('returns empty array on embed failure', async () => {
    installDom(`<div id="content"><p>${LONG_TEXT}</p></div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({
      getContentElement: () => element,
      embed: async () => { throw new Error('embedding service unavailable'); },
    });
    const extractor = fn(deps);

    const clusters = await extractor.extractParagraphClusters();

    expect(clusters).toEqual([]);
  });

  it('performance: extraction + embedding + clustering < 500ms', async () => {
    const paragraphs = Array.from({ length: 15 }, (_, i) =>
      `<p>Performance test paragraph ${i} that is long enough to pass the minimum paragraph length requirement.</p>`,
    ).join('');
    installDom(`<div id="content">${paragraphs}</div>`);
    const { createEmbeddingPageTopicExtractor: fn } = await import('./page-topic-extractor.ts');
    const element = document.getElementById('content');
    const deps = makeDeps({
      getContentElement: () => element,
      embed: async (texts) => texts.map((_, i) => makeEmbeddingVector(i)),
    });
    const extractor = fn(deps);

    const start = Date.now();
    await extractor.extractParagraphClusters();
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(500);
  });
});
