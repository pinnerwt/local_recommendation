import { describe, it, expect } from 'bun:test';
import {
  createPageTopicExtractor,
  type PageTopicExtractorDeps,
} from './page-topic-extractor.ts';

function makeDeps(
  overrides: Partial<PageTopicExtractorDeps> = {},
): PageTopicExtractorDeps {
  return {
    getTextContent: () => '',
    getContentSelector: () => null,
    getStripSelectors: () => [],
    ...overrides,
  };
}

describe('PageTopicExtractor', () => {
  it('filters out stopwords', () => {
    const text =
      'the quick brown fox which would have about your productivity tools';
    const deps = makeDeps({ getTextContent: () => text });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    // Should NOT contain stopwords
    expect(candidates.join(' ')).not.toContain('the');
    expect(candidates.join(' ')).not.toContain('which');
    expect(candidates.join(' ')).not.toContain('would');
    expect(candidates.join(' ')).not.toContain('have');
    expect(candidates.join(' ')).not.toContain('about');
    expect(candidates.join(' ')).not.toContain('your');

    // Should contain meaningful words
    expect(candidates).toContain('quick');
    expect(candidates).toContain('brown');
    expect(candidates).toContain('productivity');
  });

  it('filters out short tokens (min 4 chars)', () => {
    const text = 'ai ml to be or not to be machine learning';
    const deps = makeDeps({ getTextContent: () => text });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    // Should NOT contain short tokens
    expect(candidates.join(' ')).not.toContain('ai');
    expect(candidates.join(' ')).not.toContain('ml');
    expect(candidates.join(' ')).not.toContain('to');
    expect(candidates.join(' ')).not.toContain('be');
    expect(candidates.join(' ')).not.toContain('or');
    expect(candidates.join(' ')).not.toContain('not');

    // Should contain longer tokens
    expect(candidates).toContain('machine');
    expect(candidates).toContain('learning');
  });

  it('extracts bigrams from adjacent tokens', () => {
    const text =
      'machine learning transforms medical diagnostics through deep learning algorithms machine learning systems';
    const deps = makeDeps({ getTextContent: () => text });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    // Should find bigrams (appearing 2+ times)
    const candidateStr = candidates.join(' ');
    expect(
      candidateStr.includes('machine learning') ||
        candidateStr.includes('deep learning'),
    ).toBe(true);
  });

  it('boosts repeated terms across paragraphs (cross-paragraph consensus)', () => {
    const text =
      'Productivity tools help teams. Software boosts productivity. Unique gadgets arrive. Productivity matters most.';
    const deps = makeDeps({ getTextContent: () => text });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    // "productivity" appears 3 times, should rank higher than "unique" or "gadgets" (1 time each)
    const productivityIndex = candidates.indexOf('productivity');
    const uniqueIndex = candidates.indexOf('unique');
    const gadgetsIndex = candidates.indexOf('gadgets');

    expect(productivityIndex).toBeGreaterThanOrEqual(0); // exists
    if (uniqueIndex >= 0) {
      expect(productivityIndex).toBeLessThan(uniqueIndex);
    }
    if (gadgetsIndex >= 0) {
      expect(productivityIndex).toBeLessThan(gadgetsIndex);
    }
  });

  it('returns empty array for empty input', () => {
    const deps = makeDeps({ getTextContent: () => '' });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    expect(candidates).toEqual([]);
  });

  it('returns empty array for very short input (< 10 chars)', () => {
    const deps = makeDeps({ getTextContent: () => 'short' });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    expect(candidates).toEqual([]);
  });

  it('caps output at 20 candidates', () => {
    // Create text with 50+ unique qualifying words
    const words = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    const deps = makeDeps({ getTextContent: () => words });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    expect(candidates.length).toBeLessThanOrEqual(20);
  });

  it('handles large input (5000+ chars) without timeout', () => {
    // Create 10000 char input
    const largeText = Array.from({ length: 1000 }, () => 'productivity tools').join(
      ' ',
    );
    const deps = makeDeps({ getTextContent: () => largeText });
    const extractor = createPageTopicExtractor(deps);

    // Should complete without timeout
    const candidates = extractor.extractCandidates();

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.length).toBeLessThanOrEqual(20);
  });

  it('uses content selector when provided (clean content without nav words)', () => {
    // When getContentSelector returns a value, the caller is responsible for scoping
    // This test verifies the interface works with clean content
    const cleanContent =
      'machine learning algorithms transform data analysis productivity software';
    const deps = makeDeps({
      getTextContent: () => cleanContent,
      getContentSelector: () => 'article.main-content',
    });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    // Should produce clean candidates without nav/footer words
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates).toContain('machine');
    expect(candidates).toContain('learning');
  });
});
