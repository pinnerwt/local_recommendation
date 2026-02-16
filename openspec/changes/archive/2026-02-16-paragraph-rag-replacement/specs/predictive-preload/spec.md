## MODIFIED Requirements

### Requirement: Standalone page topic extraction with content filtering
The predictive-preload feature SHALL extract page topics by splitting page content into paragraphs using DOM-aware traversal, then embedding each paragraph directly via the local MiniLM model. The module SHALL make zero remote LLM calls. The paragraph splitter SHALL respect ExtractionPlan selectors to scope content and exclude unwanted elements.

#### Scenario: Paragraphs extracted from ExtractionPlan-filtered content
- **WHEN** the page topic extractor runs
- **WHEN** an `ExtractionPlan` with `contentSelector` is available
- **THEN** the extractor SHALL pass the content element matched by `contentSelector` to the paragraph splitter
- **THEN** elements matched by `stripSelectors` SHALL be excluded before paragraph splitting
- **THEN** the extracted paragraphs SHALL NOT include navigation, footer, or advertisement content

#### Scenario: Fallback when no ExtractionPlan available
- **WHEN** no `ExtractionPlan` exists (or `contentSelector` is null)
- **THEN** the extractor SHALL pass `document.body` to the paragraph splitter
- **THEN** paragraph extraction SHALL still function with the full page body

#### Scenario: Paragraphs returned as topic strings
- **WHEN** `extractParagraphs()` is called
- **THEN** it SHALL return an array of paragraph text strings from the DOM
- **THEN** each string SHALL be a text chunk from a block-level element (p, li, h1-h6, etc.)
- **THEN** no stopword filtering, tokenization, or frequency scoring SHALL be applied

#### Scenario: Paragraphs embedded directly
- **WHEN** `embedParagraphs()` is called
- **THEN** it SHALL call `extractParagraphs()` to get paragraph strings
- **THEN** it SHALL embed all paragraphs in a single batch via the `embed` dependency
- **THEN** it SHALL return an array of `{ text: string; embedding: number[] }` pairs

#### Scenario: Empty or short page returns empty array
- **WHEN** the page has no qualifying paragraphs (all below minimum length or no block-level elements)
- **THEN** `extractParagraphs()` SHALL return an empty array `[]`
- **THEN** `embedParagraphs()` SHALL return an empty array `[]`

### Requirement: Embedding-based topic clustering
Page paragraphs SHALL be clustered using the shared `clusterByEmbedding` utility to deduplicate semantically similar content. The clustering SHALL use the already-loaded `all-MiniLM-L6-v2` model at zero additional cost.

#### Scenario: Semantically similar paragraphs cluster together
- **WHEN** two paragraphs discuss the same topic from different angles
- **WHEN** their embedding cosine similarity exceeds 0.7
- **THEN** they SHALL be merged into a single cluster
- **THEN** the cluster representative SHALL be the first paragraph encountered

#### Scenario: Dissimilar paragraphs remain separate
- **WHEN** paragraphs cover unrelated topics
- **WHEN** their embedding cosine similarity is below 0.7
- **THEN** they SHALL remain in separate clusters

#### Scenario: Top 5 cluster representatives returned
- **WHEN** clustering produces more than 5 clusters
- **THEN** `extractParagraphClusters()` SHALL return the top 5 cluster representatives
- **THEN** clusters SHALL be sorted by member count (largest first)

#### Scenario: Embedding failure graceful fallback
- **WHEN** the local embedding model fails (throws an error)
- **THEN** `extractParagraphClusters()` SHALL return an empty array `[]`
- **THEN** no unhandled exceptions SHALL propagate
- **THEN** the system SHALL NOT make any remote LLM calls as fallback

#### Scenario: Performance within budget
- **WHEN** paragraph extraction, embedding, and clustering run end-to-end
- **THEN** the entire process SHALL complete within 500ms

## ADDED Requirements

### Requirement: Zero LLM calls for content engagement topic extraction
The content-item-tracker's `extractTopics` callback SHALL pass the content item's text through directly as a single-element topic array instead of calling the LLM to extract topic tags. This eliminates one `requestCompletion` call per content item engagement.

#### Scenario: Content text used directly as topic
- **WHEN** the user engages with a content item (dwell time or scroll threshold met)
- **THEN** the `extractTopics` callback SHALL return `[text]` — the content item's text as-is
- **THEN** zero `requestCompletion` messages SHALL be sent for topic extraction
- **THEN** the returned topic array SHALL flow into `bufferEngagementEvent` unchanged

#### Scenario: Engagement signal carries paragraph text
- **WHEN** the content-item-tracker emits a positive engagement event
- **THEN** the `topics` field in `bufferEngagementEvent` SHALL contain paragraph-length text strings
- **THEN** the downstream preference batch processor SHALL embed these strings and store them in the VectorStore

## REMOVED Requirements

### Requirement: ~~Cluster embedding exposure from page topic extractor~~ (REMOVED)
> **Reason**: Already removed by the unified-vector-store change. This removal is confirmed and inherited — the `extractTopicClusters()` method in the old interface is being replaced by `extractParagraphClusters()` which returns paragraph-based clusters instead of keyword-based clusters.
> **Migration**: Consumers use the new `extractParagraphClusters()` method which returns `Array<{ label: string; embedding: number[] }>` with paragraph text as labels.
