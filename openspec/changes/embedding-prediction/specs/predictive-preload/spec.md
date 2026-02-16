## ADDED Requirements

### Requirement: Embedding-based prediction scoring
The Predictor SHALL score outgoing links using embedding cosine similarity combined with topic preference scores instead of LLM-generated confidence. The scoring formula SHALL be `confidence = 0.6 × pageSimilarity + 0.4 × preferenceScore` where `pageSimilarity` is the cosine similarity between the link text embedding and the average page cluster embedding, and `preferenceScore` is the normalized topic preference score.

#### Scenario: Links scored by embedding similarity and preference
- **WHEN** the Predictor processes outgoing links from a page
- **THEN** each link's text SHALL be embedded via the local embedder
- **THEN** each link embedding SHALL be compared against page cluster embeddings using `denseCosineSimilarity`
- **THEN** the page similarity component SHALL be weighted at 0.6
- **THEN** the preference score component SHALL be weighted at 0.4
- **THEN** the combined score SHALL be used as the prediction confidence

#### Scenario: Fallback to preference-only scoring when no clusters available
- **WHEN** `extractTopicClusters()` returns an empty array
- **THEN** the Predictor SHALL score links using preference scores only (weight 1.0)
- **THEN** the pageSimilarity component SHALL be 0 for all links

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

### Requirement: Cluster embedding exposure from page topic extractor
The `EmbeddingPageTopicExtractor` SHALL expose cluster embeddings via a new `extractTopicClusters()` method returning `Array<{ label: string; embedding: number[] }>`. This enables downstream consumers to compute embedding similarity against page topics.

#### Scenario: extractTopicClusters returns cluster representatives with embeddings
- **WHEN** the page topic extractor processes page content with sufficient candidates
- **THEN** `extractTopicClusters()` SHALL return an array of cluster objects
- **THEN** each object SHALL contain `label` (the cluster representative text) and `embedding` (the 384-dim vector)
- **THEN** results SHALL be limited to `MAX_TOPICS` (5) clusters
- **THEN** results SHALL be sorted by cluster size descending

#### Scenario: extractTopicClusters with few candidates skips clustering
- **WHEN** fewer than `MIN_CANDIDATES_FOR_EMBEDDING` (3) heuristic candidates exist
- **THEN** `extractTopicClusters()` SHALL return the candidates with their embeddings directly
- **THEN** no clustering step SHALL be performed

#### Scenario: extractTopicClusters with no candidates returns empty
- **WHEN** no heuristic candidates are generated from the page
- **THEN** `extractTopicClusters()` SHALL return an empty array

#### Scenario: Existing extractTopics unchanged
- **WHEN** `extractTopics()` is called
- **THEN** behavior and return type SHALL be identical to before this change
- **THEN** it SHALL still return `string[]` (labels only)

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

## MODIFIED Requirements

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
The prediction context SHALL include the user's topic preference profile so the embedding scorer can factor learned interests into prediction confidence. The Predictor SHALL use topic preference scores as a weighted component (0.4) in the embedding scoring formula.

#### Scenario: Preferences used in embedding scoring formula
- **WHEN** the predictive-preload feature initializes a prediction cycle
- **WHEN** the user has stored topic preferences
- **THEN** the system SHALL fetch the preference profile via `getTopicPreferences` message
- **THEN** the preference score SHALL be combined with page similarity at weight 0.4 in the scoring formula

#### Scenario: Graceful degradation without preferences
- **WHEN** the predictive-preload feature initializes a prediction cycle
- **WHEN** the preference fetch fails or returns an empty profile
- **THEN** the system SHALL proceed with prediction using page similarity only
- **THEN** the preference component SHALL default to 0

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
