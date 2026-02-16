## Why

The predictive-preload feature currently has three structural weaknesses: (1) the `getHistory()` dependency is stubbed as `async () => []`, making the history confidence boost dead code, (2) predictions rely on post-hoc confidence boosting (+0.05/+0.02) instead of giving the LLM rich user-preference context to reason about, and (3) pre-summarization guesses page content from URL patterns via LLM rather than fetching actual page content. Adding a topic preference system with local embeddings will let the LLM make informed predictions based on learned user interests, while real page fetching will produce accurate summaries.

## What Changes

- **Add local embedding model**: Integrate Transformers.js (`all-MiniLM-L6-v2`, 384-dim) running in a Web Worker for computing semantic similarity between topics without remote API calls
- **Add topic preference store**: New IndexedDB-backed store that maintains topic → signed weight mappings with dense embedding vectors for similarity-based dedup (>0.95 cosine = merge) and unknown-topic scoring (weighted mean of top-3 similar)
- **Add per-item engagement tracking**: Track individual content items (posts, cards, sections) in the viewport via IntersectionObserver with dwell-time thresholds — positive (>3s dwell, click) and negative (<1s scroll-past) signals feed into topic preferences
- **Add batched preference updates**: MV3-compatible batch processor using `chrome.alarms` with signal buffer persisted to `chrome.storage.local` to survive service worker termination
- **Enrich prediction context**: Include user topic preference profile in `PredictionContext` so the LLM can factor learned interests into its predictions
- **Remove all post-hoc confidence boosting**: Eliminate the +0.05 outgoing link boost and +0.02 history boost from `Predictor.predict()`, along with the dead `getHistory` dependency
- **Fetch real page content for pre-summarization**: Replace the current URL-pattern-guessing approach with actual page content retrieval via background tabs (with URL fallback on failure)

## Capabilities

### New Capabilities
- `local-embedding`: Local sentence embedding model (Transformers.js) running in a Web Worker, exposing `embed(texts) → vectors` for semantic topic similarity without remote API calls
- `topic-preferences`: IndexedDB-persisted topic preference system with signed weights, embedding-based dedup, weighted-mean scoring for unknown topics, and model-change invalidation
- `content-item-engagement`: Per-visible-content-item engagement tracking using IntersectionObserver with dwell-time thresholds, LLM-based topic extraction with caching, and batched preference updates via chrome.alarms

### Modified Capabilities
- `predictive-preload`: Prediction context gains `topicPreferences` field; all post-hoc confidence boosting removed; pre-summarization fetches real page content via background tabs; navigate emits positive engagement, dismiss emits negative engagement
- `indexed-storage`: New `topicPreferences` object store added with DB_VERSION bump to 3; record schema includes topic, weight, dense embedding vector, and modelId for version tracking

## Impact

- **New infra modules**: `src/infra/embedding/`, `src/infra/engagement/`, new files in `src/infra/recommendation/`
- **Modified storage layer**: `src/infra/memory/stores.ts` (schema), `src/infra/memory/db.ts` (migration), `src/infra/storage/state-store.ts` (accessors)
- **Modified messaging layer**: `src/infra/messaging/contracts.ts` (4 new message types: `getTopicPreferences`, `scoreTopics`, `bufferEngagementEvent`, `fetchPageViaTab`)
- **Modified background handlers**: `src/entrypoints/background/handlers.ts` (new handlers), `src/entrypoints/background/index.ts` (batch processor + alarm setup)
- **Modified feature code**: `src/features/predictive-preload/predictor.ts` (simplified), `src/features/predictive-preload/index.ts` (new wiring)
- **New dependency**: `@xenova/transformers` loaded dynamically in Web Worker (not a bundled dependency)
- **Unchanged**: `up-next-bubble.ts`, `pre-summarizer.ts`, `Prediction`/`PreSummary` output interfaces, recommendation pipeline (`scorer.ts`, `pipeline.ts`, `candidate-gen.ts`, `filter.ts`), `FeedbackTracker`, `SignalCollector`, `UserEmbeddingBuilder`
