## ADDED Requirements

### Requirement: Embedding-based prediction scoring
The Predictor SHALL score outgoing links using a single VectorStore query instead of a weighted formula combining page similarity and topic preferences. The scoring SHALL be `confidence = scoreText(link.text)`, where `scoreText` delegates to embedding + VectorStore scoring via the `scoreTopics` RPC handler. The Predictor SHALL no longer compute page cluster averages.

#### Scenario: Links scored by VectorStore query
- **WHEN** the Predictor processes outgoing links from a page
- **THEN** each link's text SHALL be passed to `scoreText(link.text)` which delegates to embedding + VectorStore scoring via the RPC layer
- **THEN** the returned score SHALL be used directly as the prediction confidence
- **THEN** no page cluster embeddings SHALL be computed

#### Scenario: Cold start produces zero confidence
- **WHEN** the VectorStore is empty (no preferences stored)
- **THEN** `vectorStore.score()` SHALL return 0 for all link embeddings
- **THEN** all predictions SHALL have confidence 0
- **THEN** no predictions SHALL pass the MIN_CONFIDENCE (0.3) threshold for pre-summarization

#### Scenario: Zero LLM calls for prediction
- **WHEN** the prediction pipeline runs
- **THEN** zero `requestCompletion` calls SHALL be made for prediction scoring
- **THEN** only the pre-summarizer SHALL use LLM calls (top-1 only)

### Requirement: Link text quality filtering before scoring
The Predictor SHALL filter out links with short or generic anchor text before embedding and scoring. This prevents garbage embeddings from low-quality text.

#### Scenario: Short link text filtered out
- **WHEN** a link has anchor text shorter than 8 characters (after trimming)
- **THEN** the link SHALL be excluded from scoring
- **THEN** it SHALL NOT be embedded or appear in predictions

#### Scenario: Generic anchor text filtered out
- **WHEN** a link has generic anchor text ("Read more", "Click here", "→", "Next", "Previous")
- **THEN** the link SHALL be excluded from scoring regardless of text length

#### Scenario: Filtered links do not consume embedding calls
- **WHEN** links are filtered for text quality
- **THEN** only qualifying links SHALL be sent to the embedder
- **THEN** no embedding calls SHALL be wasted on filtered links

### Requirement: Pre-summarization limited to top-1 prediction
The pre-summarizer SHALL summarize only the single highest-confidence prediction instead of the top 3. This reduces LLM summarization calls from 3 to 1.

#### Scenario: Only top-1 prediction summarized
- **WHEN** the pre-summarizer receives multiple predictions above `MIN_CONFIDENCE` (0.3)
- **THEN** it SHALL summarize only the 1 highest-confidence prediction
- **THEN** `fetchAndExtract` SHALL be called at most 1 time

#### Scenario: Low confidence still filtered
- **WHEN** the highest-confidence prediction has confidence below 0.3
- **THEN** no summarization SHALL occur
- **THEN** zero LLM calls SHALL be made for summarization

### Requirement: ExtractionPlan-driven link extraction for predictions
The predictive-preload feature SHALL use the domain's `ExtractionPlan.primaryLinkSelector` to extract outgoing links when a plan is available, replacing the current unfiltered `querySelectorAll('a[href]')` approach. When no plan exists, the feature SHALL fall back to current behavior.

#### Scenario: Outgoing links extracted via ExtractionPlan
- **WHEN** the predictive-preload feature initializes
- **WHEN** an `ExtractionPlan` with `primaryLinkSelector` is available for the current domain
- **THEN** `extractOutgoingLinks()` SHALL use `document.querySelectorAll(plan.primaryLinkSelector)` to select links
- **THEN** each matched `<a>` element's `href` and `textContent` SHALL be extracted as `{ url, text }`
- **THEN** only links with HTTP/HTTPS URLs SHALL be included

#### Scenario: Fallback to unfiltered extraction when no plan exists
- **WHEN** the predictive-preload feature initializes
- **WHEN** no `ExtractionPlan` exists for the current domain (or the plan lacks `primaryLinkSelector`)
- **THEN** `extractOutgoingLinks()` SHALL fall back to `document.querySelectorAll('a[href]')` with HTTP/HTTPS filtering
- **THEN** behavior SHALL be identical to the current implementation

#### Scenario: Prediction quality improves with plan-filtered links
- **WHEN** outgoing links are extracted via `primaryLinkSelector`
- **THEN** the link list sent to the embedding scorer for prediction SHALL contain only primary content links
- **THEN** navigation links, site chrome, and metadata links SHALL be excluded from the prediction context

### Requirement: Topic preferences in prediction context
The prediction context SHALL no longer include the user's topic preference profile as a separate field. The VectorStore query inherently captures topic preferences through stored preference vectors. The `PredictorDeps` interface SHALL require `scoreText` with a `(text: string) => Promise<number>` signature instead of `scoreTopics`.

#### Scenario: scoreText dependency replaces old scoring methods
- **WHEN** the Predictor is constructed
- **THEN** `PredictorDeps` SHALL include `scoreText: (text: string) => Promise<number>` which delegates to VectorStore scoring via the RPC layer
- **THEN** `PredictorDeps` SHALL NOT include `scoreTopics` or `embedTexts` directly (these are encapsulated by the RPC handler)

#### Scenario: PredictionContext no longer carries topicPreferences
- **WHEN** a prediction cycle begins
- **THEN** `PredictionContext` SHALL NOT include the `topicPreferences` field
- **THEN** the system SHALL NOT fetch topic preferences via `getTopicPreferences` message

#### Scenario: Graceful operation with empty VectorStore
- **WHEN** the VectorStore contains no preference entries
- **THEN** the Predictor SHALL proceed without error
- **THEN** all confidence scores SHALL be 0

### Requirement: No post-hoc confidence boosting
The Predictor SHALL NOT apply any post-hoc confidence score adjustments. Confidence scores from the embedding scoring formula SHALL be used directly after deduplication and clamping to [-1, 1].

#### Scenario: Predictions use raw embedding confidence
- **WHEN** the embedding scorer computes confidence for each link
- **THEN** the Predictor SHALL filter out the current URL
- **THEN** the Predictor SHALL deduplicate by URL (keeping highest confidence)
- **THEN** the Predictor SHALL clamp confidence to [-1, 1]
- **THEN** the Predictor SHALL sort by confidence descending and cap at 3 results
- **THEN** no additional boosting SHALL be applied based on outgoing links or history

#### Scenario: No history dependency in Predictor
- **WHEN** the Predictor is constructed
- **THEN** `PredictorDeps` SHALL NOT include a `getHistory` method
- **THEN** no history-based boosting logic SHALL exist in the predict method

#### Scenario: Negative confidence preserved
- **WHEN** the scoring formula produces a confidence of -0.5
- **THEN** the Predictor SHALL output confidence -0.5 (not clamped to 0)

#### Scenario: Confidence clamped at lower bound
- **WHEN** the scoring formula produces a confidence of -2.0
- **THEN** the Predictor SHALL output confidence -1.0

### Requirement: Real page content for pre-summarization
The pre-summarizer SHALL fetch actual page content via a background tab instead of guessing content from URL patterns. The summary confidence threshold (MIN_CONFIDENCE) SHALL be 0.3. When page fetch fails, the system SHALL fall back to URL-based summarization.

#### Scenario: Pre-summarization with real page content
- **WHEN** a prediction has confidence above 0.3
- **THEN** the system SHALL request page content via `fetchPageViaTab` message
- **THEN** the fetched content SHALL be passed to the LLM for summarization
- **THEN** the summary SHALL reflect the actual page content

#### Scenario: Predictions below threshold filtered out
- **WHEN** a prediction has confidence 0.2 (below MIN_CONFIDENCE 0.3)
- **THEN** the pre-summarizer SHALL NOT attempt to summarize that prediction

#### Scenario: Negative confidence predictions filtered out
- **WHEN** a prediction has negative confidence
- **THEN** the pre-summarizer SHALL NOT attempt to summarize that prediction

#### Scenario: Fallback to URL-based summary on fetch failure
- **WHEN** `fetchPageViaTab` fails (timeout, tab error, network failure)
- **THEN** the system SHALL fall back to URL-based summarization
- **THEN** the system SHALL NOT crash or fail to show a prediction

#### Scenario: Background tab page fetch mechanics
- **WHEN** a page fetch is requested via `fetchPageViaTab`
- **THEN** the handler SHALL create a background tab (`active: false`)
- **THEN** the handler SHALL wait for the page to load with a 10-second timeout
- **THEN** the handler SHALL extract `document.body.innerText` via `executeScript`
- **THEN** the content SHALL be truncated to 8000 characters
- **THEN** the tab SHALL be closed in a `finally` block regardless of success or failure

### Requirement: Engagement signal emission on user actions
The predictive-preload feature SHALL emit engagement events when the user interacts with individual predictions, feeding back into the topic preference system. Navigate and dismiss actions SHALL be scoped to the specific prediction the user interacted with.

#### Scenario: Per-item navigate emits positive engagement
- **WHEN** the user clicks the "Open" button on a specific prediction item
- **THEN** the system SHALL open that prediction's URL via `openBackgroundTab`
- **THEN** the system SHALL emit a positive engagement event via `bufferEngagementEvent` message
- **THEN** the event SHALL include the specific prediction's topics and URL

#### Scenario: Per-item dismiss emits bounce signal
- **WHEN** the user clicks the dismiss button on a specific prediction item
- **THEN** the system SHALL emit a bounce signal via `reportSignal` for that specific prediction only
- **THEN** the dismissed item SHALL be removed from the bubble
- **THEN** remaining predictions SHALL stay visible

#### Scenario: Dismissing last item hides bubble
- **WHEN** the user dismisses the last remaining prediction in the bubble
- **THEN** the bubble SHALL be hidden
- **THEN** the bubble SHALL remain hidden until reset (page navigation)

### Requirement: Multi-prediction bubble display
The Up Next bubble SHALL render a stacked list of 1-3 predictions with per-item controls. The top-1 prediction SHALL display title and prose summary. Predictions 2-3 SHALL display title only. `BubbleItem.summary` SHALL be optional.

#### Scenario: Bubble renders predictions with mixed summary presence
- **WHEN** the prediction pipeline produces 3 predictions
- **THEN** the bubble SHALL render all predictions as a stacked vertical list
- **THEN** each item SHALL have a `[data-role="up-next-item"]` container
- **THEN** the top-1 item SHALL contain `[data-role="item-title"]`, `[data-role="item-summary"]`, `[data-role="item-open"]`, and `[data-role="item-dismiss"]` elements
- **THEN** items 2-3 SHALL contain `[data-role="item-title"]`, `[data-role="item-open"]`, and `[data-role="item-dismiss"]` elements without a summary div

#### Scenario: No empty whitespace when summary absent
- **WHEN** an item has `summary: undefined`
- **THEN** no summary div SHALL be created or appended to the DOM
- **THEN** there SHALL be no empty whitespace gap where the summary would be

#### Scenario: Single prediction renders correctly
- **WHEN** the prediction pipeline produces exactly 1 prediction with a summary
- **THEN** the bubble SHALL render 1 item with no empty slots or placeholder elements

#### Scenario: Zero predictions hides bubble
- **WHEN** the prediction pipeline produces 0 predictions
- **THEN** the bubble SHALL remain hidden

#### Scenario: Bubble controller state model
- **WHEN** the bubble controller is initialized
- **THEN** the state SHALL contain `items: BubbleItem[]` where each BubbleItem pairs a `Prediction` with an optional `summary` string
- **THEN** the `show()` method SHALL accept a `BubbleItem[]` array
- **THEN** the `navigate(url)` method SHALL identify the target item by URL
- **THEN** the `dismiss(url)` method SHALL remove the target item by URL

### Requirement: URL-based prediction-summary matching
Predictions SHALL be matched to their summaries by URL, not by array index. Predictions without summaries (items 2-3) SHALL still be displayed in the bubble with title only. The `summaryMap.has()` filter SHALL NOT exclude items lacking summaries.

#### Scenario: Correct matching when top-1 summary succeeds
- **WHEN** predictions [A, B, C] are returned and summary for prediction A succeeds
- **THEN** prediction A SHALL be paired with its summary
- **THEN** predictions B and C SHALL be displayed with `summary: undefined` (title only)

#### Scenario: Items without summaries still displayed
- **WHEN** predictions [A, B, C] are returned and only A is summarized
- **THEN** all 3 predictions SHALL appear in the bubble
- **THEN** items SHALL NOT be filtered by `summaryMap.has()`

#### Scenario: Summary fetch failure for top-1 falls back
- **WHEN** the top-1 prediction's page fetch fails
- **THEN** prediction A SHALL fall back to URL-based summarization
- **THEN** predictions B and C SHALL still display with title only

#### Scenario: No predictions produces no bubble
- **WHEN** the prediction pipeline produces 0 predictions (empty array)
- **THEN** the bubble SHALL remain hidden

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
