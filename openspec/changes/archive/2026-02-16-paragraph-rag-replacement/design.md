## Context

The current topic representation pipeline has three layers:

1. **Text → Keywords**: `page-topic-extractor.ts` runs NLP preprocessing (stopword filtering, unigram/bigram frequency scoring, cross-paragraph consensus boosting) to produce keyword strings. Two features (`content-filter`, `intent-labeling`) duplicate this with their own `extractTopicsFromText` + `STOPWORDS`.

2. **Keywords → Embeddings**: Keywords are embedded via `all-MiniLM-L6-v2` (384-dim) and clustered using greedy cosine similarity.

3. **Embeddings → Scores**: `scoreTopics` in `offscreen/main.ts` sums `vectorStore.score()` per embedding. Downstream consumers (`AttentionScoreTracker`, `CandidateGenerator`, `RecommendationScorer`) expect output in [-1, 1] — the sum breaks this contract when input count varies.

Additionally, three call sites in `discovery-feed/feed-assembly.ts` and `background/index.ts` + `temporal-patterns.ts` use exact string matching on topic strings (`.has()`, `.includes()`, frequency counting). These work with keywords but produce garbage with any other text representation.

The messaging contracts (`scoreTopics`, `bufferEngagementEvent`, `embedTexts`) all use `string[]` for topics — they don't care whether those strings are keywords or paragraphs.

## Goals / Non-Goals

**Goals:**
- Replace keyword extraction with direct paragraph embedding across all 5 affected features
- Apply both-sides: page analysis (query) produces paragraphs, preference storage (store) receives paragraphs
- Fix `scoreTopics` normalization to maintain [-1, 1] output contract
- Extract shared clustering utility for multi-feature reuse
- Eliminate 3 duplicated `extractTopicsFromText` implementations and 1 LLM call
- Replace all exact-string-matching on topic strings with embedding similarity

**Non-Goals:**
- No changes to messaging contract signatures or `VectorEntry` interface
- No changes to recommendation engine scoring weights (0.5/0.25/0.25)
- No keyword extraction fallback or hybrid approach
- No new LLM calls, semantic search features, or summarization capabilities
- No changes to CUSUM detector, EMA weighting, or `invalidateOnModelChange` behavior
- No full HTML parser — DOM traversal with `querySelectorAll` only

## Decisions

### 1. Paragraph splitting via DOM block-element traversal

**Decision**: Query `querySelectorAll('p, li, blockquote, h1-h6, td, figcaption, pre, details > summary')` on the content element, with length filtering and caps.

**Why not plain text splitting?** DOM structure preserves semantic paragraph boundaries that double-newline splitting loses. Pages with CSS-styled divs, lists, and tables have no reliable text-level paragraph markers. The existing `link-extractor.ts` in `src/infra/extraction/` already uses DOM traversal — this follows the same pattern.

**Why not a full HTML parser (e.g., cheerio)?** The code runs in content scripts with direct DOM access. `querySelectorAll` is native, zero-dependency, and fast. A parser adds bundle size for no benefit.

**Constraints**:
- `MIN_PARAGRAPH_LENGTH = 50` chars — filters out nav fragments, button labels
- `MAX_PARAGRAPH_LENGTH = 1500` chars — stays within `all-MiniLM-L6-v2`'s 512-token input window
- `MAX_PARAGRAPHS = 15` — caps embedding cost. Sorted by length descending to prefer substantial content.
- Fallback to `textContent.split(/\n\n/)` when DOM query yields 0 results (plain-text pages, PDFs)

**Interface**: Follows the codebase's dependency injection pattern from `page-topic-extractor.ts`:
```typescript
interface ParagraphSplitterDeps {
  getContentElement: () => HTMLElement | null;
  getStripSelectors: () => string[];
}
```

### 2. scoreTopics normalization: sum → average

**Decision**: Change `return total` to `return total / embeddings.length` in `offscreen/main.ts:55-63`.

**Why average?** Each `vectorStore.score()` call returns a value in [-1, 1] (weighted mean of top-K cosine similarities). Summing N scores produces a value in [-N, N], breaking the [-1, 1] contract that 4 downstream consumers depend on. Averaging preserves the range regardless of input count.

**Why not normalize downstream?** The bug is in `scoreTopics`, not in its consumers. Fixing at the source is cleaner than adding clamps in 4 places. The consumers' normalization formulas (`(raw + 1) / 2`) are correct when input is in [-1, 1].

### 3. Shared embedding clustering utility

**Decision**: Extract `clusterCandidates()` from `page-topic-extractor.ts:125-152` into `src/infra/vector-store/embedding-cluster.ts` as a generic `clusterByEmbedding<T>()` function.

**Why extract?** Three features need semantic clustering: page-topic-extractor (paragraph dedup), feed-assembly (exploratory detection), and temporal-patterns (topic aggregation). The algorithm is identical — greedy assign-to-nearest-cluster with cosine threshold.

**Why colocate with vector-store?** It uses `denseCosineSimilarity` from `vector-store.ts` and operates on embeddings. The vector-store directory is the natural home for embedding operations.

**Interface**:
```typescript
interface ClusterResult<T> {
  representative: T;
  members: T[];
  embedding: number[];
}
function clusterByEmbedding<T>(items: T[], embeddings: number[][], threshold: number): ClusterResult<T>[]
```

### 4. Both-sides paragraph representation

**Decision**: Use paragraph text as the topic string on both the query side (page analysis → `scoreTopics`) and the store side (engagement events → `bufferEngagementEvent`). No conversion or normalization between sides.

**Why this works**: The messaging contracts already use `string[]` for topics. `scoreTopics` embeds inputs and queries VectorStore — it doesn't care if the strings are keywords or paragraphs. `bufferEngagementEvent` passes topics through to the preference batch processor which calls `vectorStore.insert()` with embeddings — again, string content is irrelevant to the pipeline.

**What changes**: The `topics` field semantically shifts from short keywords ("machine learning", "react hooks") to paragraph-length text. This is invisible to the type system but changes the behavior of any code doing exact string comparison on topics.

### 5. Embedding similarity replaces exact-string-matching

**Decision**: Replace three exact-string-matching patterns with embedding-based similarity:

| Call site | Current pattern | Replacement |
|-----------|----------------|-------------|
| `feed-assembly.ts:isExploratory()` | `topicFrequency.get(topic) === 1` | `clusterByEmbedding` — items in small/unique clusters are exploratory |
| `temporal-patterns.ts:80-90` | `topicCounts.set(topic, count+1)` | `clusterByEmbedding` — cluster representatives become slot topics, cluster size replaces string frequency |
| `background/index.ts:195,242` | `normalizedTopics.has(topic)` / `pattern.topics.includes(topic)` | `denseCosineSimilarity` with threshold (0.6) — embed both sides, check similarity |

**Why not fuzzy string matching?** These features will receive paragraph text. No amount of string normalization makes "The article discusses advances in neural network architectures..." match "Recent breakthroughs in deep learning have enabled...". Semantic similarity requires embeddings.

**Added dependency**: `feed-assembly` and `temporal-patterns` gain an `embedTexts` dependency for the embedding calls. This is wired through the existing messaging layer (`sendMessage('embedTexts', ...)`).

### 6. LLM call elimination in content-item-tracker

**Decision**: Replace `extractTopics: async (text) => { sendMessage('requestCompletion', ...) }` with `extractTopics: async (text) => [text]` — the content item's text IS the paragraph, pass it directly.

**Why this works**: The `extractTopics` callback in `ContentItemTrackerDeps` returns `string[]` which flows into `bufferEngagementEvent({ topics })`. With paragraph RAG, the text chunk is already the correct granularity for embedding. An LLM call to "extract 3-5 topic tags" was only needed when topics had to be keywords.

### 7. Content-filter and intent-labeling: inline replacement, no paragraph splitter import

**Decision**:
- **content-filter**: Pass section `textContent` directly to `scoreTopics` (truncated to 1500 chars). Sections are already section-sized DOM elements — splitting them into paragraphs is unnecessary.
- **intent-labeling**: Import `splitIntoParagraphs` for the LLM reason-generation prompt context (replace keyword list with 3 paragraphs of page content).

**Why different approaches?** Content-filter scores individual DOM sections that are already paragraph-to-section sized. Splitting a `<section>` into sub-paragraphs adds complexity for no scoring benefit. Intent-labeling needs page-level context for its LLM prompt, so the paragraph splitter gives better context than `document.body.textContent.slice(0, N)`.

## Risks / Trade-offs

**[Embedding cost increase]** → Paragraphs are longer than keywords, so individual embedding calls process more tokens. Mitigated by the `MAX_PARAGRAPHS = 15` cap and the 1500-char truncation. The model handles variable-length input natively — cost is in call count, not token length, since embedding runs locally.

**[Exploratory ratio shift]** → The `feed-assembly` exploratory detection algorithm changes fundamentally. The 30% target ratio is maintained by tuning `EXPLORATORY_SIMILARITY_THRESHOLD = 0.7`, but the exact distribution may differ from keyword-based detection. Mitigated by the fact there are no users yet — no behavioral regression to worry about.

**[Temporal pattern quality]** → Embedding-based topic aggregation may cluster differently than exact string counting. A topic that appeared as the keyword "react" in 5 events will now be 5 different paragraph texts that cluster by semantic similarity. This should produce better-quality patterns (semantic grouping > string identity), but the confidence weighting changes. Mitigated by existing test coverage being rewritten to validate the new behavior.

**[No fallback]** → If paragraph splitting produces poor results on a page type (e.g., single-page apps with dynamic content), there's no keyword extraction fallback. This is an explicit design choice per user requirement. Mitigated by the double-newline fallback in the paragraph splitter for pages with no block-level elements.
