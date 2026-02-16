## ADDED Requirements

### Requirement: Standalone page topic extraction with content filtering
The predictive-preload feature SHALL extract page topics using a standalone module that filters content via ExtractionPlan selectors, applies stopword-aware tokenization with bigram support, and clusters candidates using local MiniLM embeddings. The module SHALL make zero remote LLM calls.

#### Scenario: Topics extracted from ExtractionPlan-filtered content
- **WHEN** the page topic extractor runs
- **WHEN** an `ExtractionPlan` with `contentSelector` is available
- **THEN** the extractor SHALL scope text extraction to the content matched by `contentSelector`
- **THEN** elements matched by `stripSelectors` SHALL be excluded (nav, footer, sidebar, ads)
- **THEN** the extracted text SHALL NOT include navigation, footer, or advertisement content

#### Scenario: Fallback when no ExtractionPlan available
- **WHEN** no `ExtractionPlan` exists (or `contentSelector` is null)
- **THEN** the extractor SHALL use `document.body.textContent` as input
- **THEN** topic extraction SHALL still function with the full page text

#### Scenario: Stopword filtering removes common words
- **WHEN** input text contains stopwords (the, this, that, with, from, have, about, your, into, there, their, were, which, would, could, should)
- **THEN** stopwords SHALL NOT appear in the candidate list
- **THEN** only tokens with length >= 4 characters SHALL be considered

#### Scenario: Bigram extraction for multi-word topics
- **WHEN** input text contains "machine learning transforms diagnostics"
- **THEN** the extractor SHALL generate bigram candidates such as "machine learning"
- **THEN** bigrams SHALL be included alongside unigram candidates

#### Scenario: Cross-paragraph consensus boosts repeated terms
- **WHEN** a term appears in 2+ paragraphs of the input text
- **THEN** that term SHALL receive a higher weight in candidate ranking
- **THEN** terms appearing in only one paragraph SHALL rank lower

#### Scenario: Input truncation for performance
- **WHEN** the input text exceeds 5000 characters
- **THEN** the extractor SHALL truncate to 5000 characters before processing
- **THEN** topic extraction SHALL complete within 500ms

#### Scenario: Output candidate cap
- **WHEN** tokenization produces more than 20 unique candidates
- **THEN** the extractor SHALL return at most 20 candidates sorted by score
- **THEN** candidates SHALL be ordered by frequency and cross-paragraph consensus weight

#### Scenario: Empty or short input returns empty array
- **WHEN** the input text is empty or shorter than meaningful extraction threshold
- **THEN** the extractor SHALL return an empty array `[]`

### Requirement: Embedding-based topic clustering
Heuristic topic candidates SHALL be clustered using local MiniLM embeddings to deduplicate semantically similar terms. The clustering SHALL use the already-loaded `all-MiniLM-L6-v2` model at zero additional cost.

#### Scenario: Semantically similar candidates cluster together
- **WHEN** candidates include "machine learning" and "ML algorithms"
- **WHEN** their embedding cosine similarity exceeds 0.7
- **THEN** they SHALL be merged into a single cluster
- **THEN** the cluster representative SHALL be the term with the highest TF-IDF score

#### Scenario: Dissimilar candidates remain separate
- **WHEN** candidates include "machine learning" and "cooking recipes"
- **WHEN** their embedding cosine similarity is below 0.7
- **THEN** they SHALL remain in separate clusters

#### Scenario: Top 5 cluster representatives returned
- **WHEN** clustering produces more than 5 clusters
- **THEN** the system SHALL return the top 5 cluster representatives
- **THEN** clusters SHALL be sorted by size (largest first)

#### Scenario: Embedding failure graceful fallback
- **WHEN** the local embedding model fails (throws an error)
- **THEN** `extractTopics()` SHALL return an empty array `[]`
- **THEN** no unhandled exceptions SHALL propagate
- **THEN** the system SHALL NOT make any remote LLM calls as fallback

#### Scenario: Few candidates skip embedding
- **WHEN** fewer than 3 heuristic candidates are generated
- **THEN** the system SHALL return the candidates directly without embedding
- **THEN** no embedding model calls SHALL be made

#### Scenario: Performance within budget
- **WHEN** topic extraction runs including embedding and clustering
- **THEN** the entire process SHALL complete within 500ms

### Requirement: CUSUM-driven alpha boost in batch processor
The preference batch processor SHALL use a global CUSUM change-point detector to identify sustained shifts in engagement signal direction. When a shift is detected, the processor SHALL temporarily boost the EMA alpha for faster adaptation. CUSUM state SHALL persist in `chrome.storage.local` to survive MV3 service worker restarts.

#### Scenario: Normal mixed signals do not trigger CUSUM
- **WHEN** the batch processor processes a batch with mixed positive and negative signals
- **THEN** the CUSUM detector SHALL NOT trigger
- **THEN** the EMA alpha SHALL remain at normal values (ALPHA_CHANGE/ALPHA_REINFORCE)

#### Scenario: Sustained burst triggers alpha boost
- **WHEN** the batch processor processes a batch where signals are predominantly in one direction
- **WHEN** the CUSUM detector triggers (cumulative sum exceeds threshold)
- **THEN** the processor SHALL temporarily use boosted alpha (2x normal) for remaining events in the batch

#### Scenario: CUSUM state persisted after batch
- **WHEN** a batch finishes processing
- **THEN** the processor SHALL call `persistCusumState()` with the detector's current state
- **THEN** the state SHALL be stored under key `cusum_detector_state` in `chrome.storage.local`

#### Scenario: CUSUM state loaded on startup
- **WHEN** a new batch processing cycle begins
- **THEN** the processor SHALL call `getCusumState()` to load persisted state
- **WHEN** persisted state exists
- **THEN** the CUSUM detector SHALL be initialized with the loaded state via `loadState()`

#### Scenario: Cold start with no persisted state
- **WHEN** `getCusumState()` returns `undefined` (first run or cleared storage)
- **THEN** the processor SHALL create a fresh CUSUM detector with default state (gPlus=0, gMinus=0)
- **THEN** processing SHALL proceed normally without errors
