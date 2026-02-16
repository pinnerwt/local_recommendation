## Why

The keyword extraction pipeline in `page-topic-extractor.ts` (stopword filtering, unigram/bigram frequency scoring, cross-paragraph consensus boosting) is unnecessary overhead for an embedding-based system. In standard RAG architecture, you embed text chunks directly — no NLP preprocessing needed. This pipeline is also duplicated across 3 features (`content-filter`, `intent-labeling`, and `page-topic-extractor`) with inconsistent implementations, and causes downstream bugs: `scoreTopics` sums instead of averages, and exact-string-matching on topic strings breaks completely when inputs shift from keywords to paragraphs.

## What Changes

- **Add** HTML-aware paragraph splitter that extracts text chunks from DOM structure using `querySelectorAll` on block-level elements, replacing keyword extraction as the text segmentation strategy
- **Add** shared embedding clustering utility extracted from `page-topic-extractor.ts` for reuse across features needing semantic grouping
- **Fix** `scoreTopics` normalization bug (sum → average) so output stays in [-1, 1] regardless of input count — all downstream consumers (`AttentionScoreTracker`, `CandidateGenerator`, `RecommendationScorer`) depend on this range
- **BREAKING** Rewrite `page-topic-extractor` to use paragraph-level RAG: DOM paragraphs → embeddings → clusters, removing all keyword extraction code (stopwords, bigrams, consensus scoring)
- **Remove** duplicated `extractTopicsFromText` + `STOPWORDS` from `content-filter` and `intent-labeling` (3 independent implementations → 0)
- **Remove** 1 LLM call per content item engagement in `predictive-preload` (content-item-tracker topic extraction becomes passthrough)
- **Replace** exact-string-matching on topic strings with embedding similarity in `discovery-feed` (exploratory detection) and `temporal-routines` (topic aggregation + background domain matching)

## Capabilities

### New Capabilities
- `paragraph-splitting`: HTML-aware DOM paragraph extraction — splits page content into text chunks using block-level element traversal, with length filtering, truncation caps, and double-newline fallback
- `embedding-clustering`: Generic greedy clustering utility that groups items by embedding cosine similarity above a threshold, returning cluster representatives — extracted from page-topic-extractor for multi-feature reuse

### Modified Capabilities
- `predictive-preload`: Topic extraction requirements change from keyword pipeline (stopword filtering, bigram extraction, cross-paragraph consensus boosting, candidate capping at 20) to paragraph-level RAG (DOM paragraph splitting → direct embedding → semantic clustering). The `extractTopicClusters` and `extractCandidates` behavioral contracts change completely. LLM topic extraction call in content-item-tracker is eliminated.

## Impact

- **Code**: 11+ files modified across `src/infra/extraction/`, `src/infra/vector-store/`, `src/entrypoints/offscreen/`, `src/entrypoints/background/`, and 5 feature directories (`predictive-preload`, `content-filter`, `intent-labeling`, `discovery-feed`, `temporal-routines`)
- **APIs**: No messaging contract signature changes — `scoreTopics({ topics: string[] })`, `bufferEngagementEvent({ topics: string[] })`, `embedTexts({ texts: string[] })` keep their shapes. The `topics` payload semantics change from keywords to paragraph text.
- **Dependencies**: No new external dependencies. Uses existing `all-MiniLM-L6-v2` model (384-dim, 512 token limit) and `denseCosineSimilarity` from vector-store.
- **LLM usage**: Net reduction — eliminates 1 LLM call per content item engagement. No new LLM calls added.
- **Migration**: None required — AGENTS.md confirms no users yet.
