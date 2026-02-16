## REMOVED Requirements

### Requirement: Topic preference storage with signed weights
**Reason**: Fully absorbed into the `vector-store` capability. The VectorStore provides the same functionality (dense embedding storage, signed weights, IndexedDB persistence) with a generalized interface that all features query.
**Migration**: Replace all `createTopicPreferenceStore()` usages with VectorStore. The VectorStore's `insert()`, `adjustWeight()`, `score()`, `getAll()`, and `invalidateOnModelChange()` methods replace the equivalent topic-preference-store methods. Existing `TopicPreferenceRecord` data in IndexedDB SHALL be migrated to `vectorEntries` format on first VectorStore initialization.

### Requirement: Embedding-based topic deduplication
**Reason**: Absorbed into vector-store capability. The VectorStore implements identical dedup logic: cosine similarity > 0.95 triggers EMA merge with the same ALPHA_CHANGE (0.13) and ALPHA_REINFORCE (0.048) constants.
**Migration**: No behavioral change. The dedup logic is preserved identically in VectorStore.

### Requirement: Embedding-based topic scoring
**Reason**: Absorbed into vector-store capability. The VectorStore's `score()` method implements the same `Σ(similarity × weight) / K` formula with TOP_K=3.
**Migration**: Replace `topicStore.score(topics)` calls with `vectorStore.score(embeddedTopics)`. Note: the VectorStore operates on embeddings rather than topic strings, so callers must embed topics before querying.

### Requirement: Model change invalidation
**Reason**: Absorbed into vector-store capability. The VectorStore's `invalidateOnModelChange()` removes entries with mismatched modelId.
**Migration**: Replace `topicStore.invalidateOnModelChange(modelId)` with `vectorStore.invalidateOnModelChange(modelId)`.

### Requirement: Direction-aware asymmetric EMA scoring
**Reason**: Absorbed into vector-store capability. The VectorStore preserves the exact same EMA constants (ALPHA_CHANGE=0.13, ALPHA_REINFORCE=0.048) and direction-detection logic.
**Migration**: No behavioral change. EMA parameters and logic are identical in VectorStore.
