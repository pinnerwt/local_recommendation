## MODIFIED Requirements

### Requirement: Embedding-based prediction scoring
The Predictor SHALL score outgoing links using a single VectorStore query instead of a weighted formula combining page similarity and topic preferences. The scoring SHALL be `confidence = vectorStore.score(linkEmbedding, topK=3)`, where the VectorStore returns the weighted mean of the top-K most similar stored preference vectors. The Predictor SHALL no longer require a `scoreTopics` dependency or compute page cluster averages.

#### Scenario: Links scored by VectorStore query
- **WHEN** the Predictor processes outgoing links from a page
- **THEN** each link's text SHALL be embedded via the local embedder
- **THEN** each link embedding SHALL be passed to `vectorStore.score(linkEmbedding)`
- **THEN** the returned score SHALL be used directly as the prediction confidence
- **THEN** no page cluster embeddings SHALL be computed
- **THEN** no `scoreTopics` call SHALL be made

#### Scenario: Cold start produces zero confidence
- **WHEN** the VectorStore is empty (no preferences stored)
- **THEN** `vectorStore.score()` SHALL return 0 for all link embeddings
- **THEN** all predictions SHALL have confidence 0
- **THEN** no predictions SHALL pass the MIN_CONFIDENCE (0.3) threshold for pre-summarization

#### Scenario: Zero LLM calls for prediction
- **WHEN** the prediction pipeline runs
- **THEN** zero `requestCompletion` calls SHALL be made for prediction scoring
- **THEN** only the pre-summarizer SHALL use LLM calls (top-1 only)

### Requirement: Topic preferences in prediction context
The prediction context SHALL no longer include the user's topic preference profile as a separate field. The VectorStore query inherently captures topic preferences through stored preference vectors. The `PredictorDeps` interface SHALL require `vectorStore` with a `score(embedding: number[]) => Promise<number>` method instead of `scoreTopics`.

#### Scenario: VectorStore dependency replaces scoreTopics
- **WHEN** the Predictor is constructed
- **THEN** `PredictorDeps` SHALL include `vectorStore` with `score` method
- **THEN** `PredictorDeps` SHALL NOT include `scoreTopics`
- **THEN** `PredictorDeps` SHALL still include `embedTexts`

#### Scenario: PredictionContext no longer carries topicPreferences
- **WHEN** a prediction cycle begins
- **THEN** `PredictionContext` SHALL NOT include the `topicPreferences` field
- **THEN** the system SHALL NOT fetch topic preferences via `getTopicPreferences` message

#### Scenario: Graceful operation with empty VectorStore
- **WHEN** the VectorStore contains no preference entries
- **THEN** the Predictor SHALL proceed without error
- **THEN** all confidence scores SHALL be 0

## REMOVED Requirements

### Requirement: Cluster embedding exposure from page topic extractor
**Reason**: The Predictor no longer computes page cluster averages. The `extractTopicClusters()` method and `meanEmbedding()`/`dotProduct()` helpers are no longer needed for prediction scoring. The VectorStore query replaces the dual-signal formula that required cluster embeddings.
**Migration**: Remove `extractTopicClusters()` from `EmbeddingPageTopicExtractor`. The existing `extractTopics()` method (returning `string[]` labels) remains unchanged. Features that need embeddings can call the embedder directly.
