## Why

The codebase has fragmented scoring: each feature (predictive preload, content filter, discovery feed, intent labeling) implements its own scoring formula pulling from scattered sources — sparse `Record<string, number>` TopicVectors, dense `number[384]` embeddings, and LLM calls. The existing `topic-preference-store.ts` is already a proto-vector store (embed → store with weight → cosine search → weighted mean). Generalizing it into a unified VectorStore eliminates the sparse/dense dual-embedding architecture and replaces four ad-hoc scoring formulas with a single query interface.

## What Changes

- **New**: `src/infra/vector-store/` — VectorStore service with dense 384-dim embeddings, k-NN cosine search, IndexedDB persistence, direction-aware EMA weight updates, and dedup-on-insert
- **Modified**: Engagement pipeline (`PreferenceBatchProcessor`) writes to VectorStore instead of topic-preference-store
- **Modified**: Predictive preload scoring — replaces `0.6 × dot(linkEmb, pageAvg) + 0.4 × normalize(scoreTopics())` with `vectorStore.score(linkEmbedding)`
- **Modified**: Content filter attention scoring — replaces `cosineSimilarity(sparseUserEmb, sparseTopicVec) × 100` with VectorStore score mapped to 0-100
- **Modified**: Discovery feed relevance scoring — replaces sparse cosine similarity with VectorStore score, keeps recency/engagement weights unchanged
- **Modified**: Intent labeling — splits LLM `batchScore` into VectorStore (numeric score) + LLM (reason text only)
- **Modified**: Data portability — export/import targets `vectorEntries` store instead of `topicPreferences`
- **Modified**: IndexedDB schema — new `vectorEntries` object store, DB_VERSION bump
- **BREAKING**: `topic-preference-store.ts` and `user-embedding.ts` removed (absorbed into VectorStore)
- **BREAKING**: Sparse `cosineSimilarity()` and `topicsToVector()` removed from scorer

## Capabilities

### New Capabilities
- `vector-store`: Unified vector store service — dense embedding storage with metadata (weight, label, domain, lastSeen), brute-force k-NN cosine search, IndexedDB persistence, direction-aware EMA weight updates (ALPHA_CHANGE=0.13, ALPHA_REINFORCE=0.048), dedup threshold (0.95), configurable TOP_K (default 3), cold-start neutral score (0), score range [-1, 1]

### Modified Capabilities
- `predictive-preload`: Scoring source changes from dual-signal formula (page similarity + topic preferences) to single VectorStore query
- `content-filter`: Initial attention score derivation changes from sparse cosine similarity to VectorStore score mapped to 0-100 range
- `recommendation-engine`: Relevance scoring in scorer and candidate-gen changes from sparse cosine similarity to VectorStore query; recency/engagement weights unchanged
- `intent-labeling`: Numeric scoring moves from LLM batchScore to VectorStore; LLM retained only for reason text generation
- `topic-preferences`: Fully absorbed into vector-store — capability deprecated and removed
- `data-portability`: Export/import format changes from `topicPreferences` to `vectorEntries` store
- `indexed-storage`: New `vectorEntries` object store added, DB_VERSION bumped
- `content-item-engagement`: PreferenceBatchProcessor dependency interface changes — `adjustWeight(topic, delta)` becomes embedding-aware via VectorStore

## Impact

- **Code**: `src/infra/vector-store/` (new), `src/infra/recommendation/` (scorer, candidate-gen, preference-batch-processor, topic-preference-store removed, user-embedding removed), `src/features/predictive-preload/` (predictor, index), `src/features/content-filter/` (attention-score), `src/features/intent-labeling/` (scoring), `src/infra/memory/` (db.ts, stores.ts, portability.ts), `src/entrypoints/background/` (handlers, index)
- **Storage**: IndexedDB schema change (new `vectorEntries` store, DB_VERSION 3→4); existing `topicPreferences` data requires migration on upgrade
- **Dependencies**: No new external dependencies (brute-force implementation first; EdgeVec/WASM deferred)
- **APIs**: Internal RPC handlers (`scoreTopics`, `getTopicPreferences`) change implementation but not protocol shape
- **UI**: No changes — bubble, badges, dimmer, highlighter unaffected
