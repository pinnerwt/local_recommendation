import { describe, it, expect } from 'bun:test';
import {
  createPageTopicExtractor,
  type PageTopicExtractorDeps,
  createEmbeddingPageTopicExtractor,
  type EmbeddingPageTopicExtractorDeps,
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

  it('boosts terms appearing in 2+ paragraphs over single-paragraph terms', () => {
    const text = [
      'Analytics tools improve team workflows daily.',
      'Data analytics platforms scale across organizations.',
      'Kubernetes kubernetes containers handle deployment.',
    ].join('\n');
    const deps = makeDeps({ getTextContent: () => text });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    const analyticsIndex = candidates.indexOf('analytics');
    const kubernetesIndex = candidates.indexOf('kubernetes');

    expect(analyticsIndex).toBeGreaterThanOrEqual(0);
    expect(kubernetesIndex).toBeGreaterThanOrEqual(0);
    expect(analyticsIndex).toBeLessThan(kubernetesIndex);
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

  it('caller-filtered content excludes nav/footer words', () => {
    const filteredContent =
      'machine learning algorithms transform data analysis productivity software';
    const deps = makeDeps({
      getTextContent: () => filteredContent,
      getContentSelector: () => 'article.main-content',
      getStripSelectors: () => ['nav', 'footer', '.sidebar'],
    });
    const extractor = createPageTopicExtractor(deps);
    const candidates = extractor.extractCandidates();

    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates).toContain('machine');
    expect(candidates).toContain('learning');
    expect(candidates.join(' ')).not.toContain('navigation');
    expect(candidates.join(' ')).not.toContain('footer');
  });
});

function makeEmbeddingVector(seed: number): number[] {
  // Create a deterministic 384-dim vector from seed
  const vec = new Array(384).fill(0);
  vec[0] = Math.cos(seed);
  vec[1] = Math.sin(seed);
  // Normalize
  const norm = Math.sqrt(vec[0] ** 2 + vec[1] ** 2);
  vec[0] /= norm;
  vec[1] /= norm;
  return vec;
}

function makeEmbeddingDeps(
  overrides: Partial<EmbeddingPageTopicExtractorDeps> = {},
): EmbeddingPageTopicExtractorDeps {
  return {
    getTextContent: () => '',
    getContentSelector: () => null,
    getStripSelectors: () => [],
    embed: async (_texts) => [],
    ...overrides,
  };
}

describe('embedding-based topic clustering', () => {
  it('similar candidates cluster together', async () => {
    const text = 'machine learning cooking machine learning cooking';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        return texts.map((t) => {
          if (t === 'machine' || t === 'learning') return makeEmbeddingVector(1);
          if (t === 'cooking') return makeEmbeddingVector(100);
          return makeEmbeddingVector(0);
        });
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const topics = await extractor.extractTopics();

    // "machine" and "learning" should cluster together (similar vectors)
    // "cooking" should be separate (distant vector)
    // Result should have fewer than 3 topics (clustered)
    expect(topics.length).toBeLessThan(3);
    expect(topics.length).toBeGreaterThan(0);
  });

  it('dissimilar candidates stay separate', async () => {
    const text = 'alpha beta gamma delta epsilon';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        return texts.map((_, i) => makeEmbeddingVector(i * 100));
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const topics = await extractor.extractTopics();

    // All candidates have distant vectors, should stay separate
    // But capped at 5 topics
    expect(topics.length).toBeGreaterThan(0);
    expect(topics.length).toBeLessThanOrEqual(5);
  });

  it('embed failure returns empty array', async () => {
    const text = 'machine learning productivity';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (_texts) => {
        throw new Error('embedding service unavailable');
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const topics = await extractor.extractTopics();

    expect(topics).toEqual([]);
  });

  it('less than 3 candidates skip embedding', async () => {
    const text = 'productivity tools';
    let embedCalled = false;
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        embedCalled = true;
        return texts.map(() => makeEmbeddingVector(0));
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const topics = await extractor.extractTopics();

    // Should return candidates directly without calling embed
    expect(embedCalled).toBe(false);
    expect(topics.length).toBeGreaterThan(0);
    expect(topics).toContain('productivity');
    expect(topics).toContain('tools');
  });

  it('output capped at 5 topics', async () => {
    // Create text with 20 unique words
    const words = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
    const deps = makeEmbeddingDeps({
      getTextContent: () => words,
      embed: async (texts) => {
        // All different vectors (no clustering)
        return texts.map((_, i) => makeEmbeddingVector(i * 100));
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const topics = await extractor.extractTopics();

    expect(topics.length).toBeLessThanOrEqual(5);
  });

  it('performance — extraction < 500ms', async () => {
    const text = Array.from({ length: 100 }, () => 'productivity tools').join(' ');
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        // Fast mock embedder
        return texts.map((_, i) => makeEmbeddingVector(i));
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);

    const start = Date.now();
    await extractor.extractTopics();
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(500);
  });
});

describe('extractTopicClusters', () => {
  it('returns array of cluster representatives with 384-dim embeddings', async () => {
    const text = 'machine learning cooking machine learning cooking';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        return texts.map((t) => {
          if (t === 'machine' || t === 'learning') return makeEmbeddingVector(1);
          if (t === 'cooking') return makeEmbeddingVector(100);
          return makeEmbeddingVector(0);
        });
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const clusters = await extractor.extractTopicClusters();

    expect(Array.isArray(clusters)).toBe(true);
    expect(clusters.length).toBeGreaterThan(0);
    
    for (const cluster of clusters) {
      expect(typeof cluster.label).toBe('string');
      expect(Array.isArray(cluster.embedding)).toBe(true);
      expect(cluster.embedding.length).toBe(384);
      // Check embedding is normalized (roughly)
      const norm = Math.sqrt(cluster.embedding.reduce((sum, v) => sum + v * v, 0));
      expect(norm).toBeCloseTo(1, 1);
    }
  });

  it('respects MAX_TOPICS (5) limit sorted by cluster size descending', async () => {
    // Create text with 20 unique words
    const words = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
    const deps = makeEmbeddingDeps({
      getTextContent: () => words,
      embed: async (texts) => {
        // All different vectors (no clustering)
        return texts.map((_, i) => makeEmbeddingVector(i * 100));
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const clusters = await extractor.extractTopicClusters();

    expect(clusters.length).toBeLessThanOrEqual(5);
  });

  it('returns empty array when no candidates (empty/short text)', async () => {
    const deps = makeEmbeddingDeps({
      getTextContent: () => '',
      embed: async (texts) => texts.map(() => makeEmbeddingVector(0)),
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const clusters = await extractor.extractTopicClusters();

    expect(clusters).toEqual([]);
  });

  it('returns candidates with embeddings directly when fewer than MIN_CANDIDATES_FOR_EMBEDDING (3)', async () => {
    const text = 'productivity tools';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        return texts.map((_, i) => makeEmbeddingVector(i));
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const clusters = await extractor.extractTopicClusters();

    expect(clusters.length).toBe(2);
    expect(clusters.some((c) => c.label === 'productivity')).toBe(true);
    expect(clusters.some((c) => c.label === 'tools')).toBe(true);
    
    // Each should have 384-dim embedding
    for (const cluster of clusters) {
      expect(cluster.embedding.length).toBe(384);
    }
  });

  it('clusters similar candidates and returns representatives', async () => {
    const text = 'machine learning cooking machine learning cooking';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        return texts.map((t) => {
          if (t === 'machine' || t === 'learning') return makeEmbeddingVector(1);
          if (t === 'cooking') return makeEmbeddingVector(100);
          return makeEmbeddingVector(0);
        });
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const clusters = await extractor.extractTopicClusters();

    // "machine" and "learning" should cluster together (similar vectors)
    // "cooking" should be separate (distant vector)
    // Result should have fewer than 3 clusters
    expect(clusters.length).toBeLessThan(3);
    expect(clusters.length).toBeGreaterThan(0);
  });

  it('embed failure returns empty array', async () => {
    const text = 'machine learning productivity';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (_texts) => {
        throw new Error('embedding service unavailable');
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const clusters = await extractor.extractTopicClusters();

    expect(clusters).toEqual([]);
  });

  it('existing extractTopics() behavior unchanged', async () => {
    const text = 'machine learning cooking machine learning cooking';
    const deps = makeEmbeddingDeps({
      getTextContent: () => text,
      embed: async (texts) => {
        return texts.map((t) => {
          if (t === 'machine' || t === 'learning') return makeEmbeddingVector(1);
          if (t === 'cooking') return makeEmbeddingVector(100);
          return makeEmbeddingVector(0);
        });
      },
    });
    const extractor = createEmbeddingPageTopicExtractor(deps);
    const topics = await extractor.extractTopics();

    // Should still return string array
    expect(Array.isArray(topics)).toBe(true);
    expect(topics.every((t) => typeof t === 'string')).toBe(true);
    expect(topics.length).toBeGreaterThan(0);
  });
});
