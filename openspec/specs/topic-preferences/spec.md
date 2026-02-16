## ~~ADDED Requirements~~ (ALL REMOVED — absorbed into vector-store)

> **Removed by**: unified-vector-store change
> **Reason**: All topic-preferences functionality has been absorbed into the unified `vector-store` capability. The VectorStore provides the same functionality (dense embedding storage, signed weights, IndexedDB persistence, dedup, scoring, EMA updates) with a generalized interface that all features query.
> **Migration**: Replace all `createTopicPreferenceStore()` usages with VectorStore. Existing `TopicPreferenceRecord` data in IndexedDB is migrated to `vectorEntries` format on first VectorStore initialization.

### ~~Requirement: Topic preference storage with signed weights~~ (REMOVED)
> Absorbed into `vector-store` capability. The VectorStore's `insert()`, `adjustWeight()`, `score()`, `getAll()`, and `invalidateOnModelChange()` methods replace the equivalent topic-preference-store methods.

### ~~Requirement: Embedding-based topic deduplication~~ (REMOVED)
> Absorbed into `vector-store` capability. The VectorStore implements identical dedup logic: cosine similarity > 0.95 triggers EMA merge with the same ALPHA_CHANGE (0.13) and ALPHA_REINFORCE (0.048) constants.

### ~~Requirement: Embedding-based topic scoring~~ (REMOVED)
> Absorbed into `vector-store` capability. The VectorStore's `score()` method implements the same `Σ(similarity × weight) / K` formula with TOP_K=3. Note: the VectorStore operates on embeddings rather than topic strings, so callers must embed topics before querying.

### ~~Requirement: Model change invalidation~~ (REMOVED)
> Absorbed into `vector-store` capability. The VectorStore's `invalidateOnModelChange()` removes entries with mismatched modelId.

### ~~Requirement: Direction-aware asymmetric EMA scoring~~ (REMOVED)
> Absorbed into `vector-store` capability. The VectorStore preserves the exact same EMA constants (ALPHA_CHANGE=0.13, ALPHA_REINFORCE=0.048) and direction-detection logic.
