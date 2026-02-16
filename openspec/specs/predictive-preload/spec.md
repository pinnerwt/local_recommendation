## ADDED Requirements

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
- **THEN** the link list sent to the LLM for prediction SHALL contain only primary content links
- **THEN** navigation links, site chrome, and metadata links SHALL be excluded from the prediction context

### Requirement: Topic preferences in prediction context
The prediction context SHALL include the user's topic preference profile so the LLM can factor learned interests into its predictions. The Predictor SHALL accept an optional `topicPreferences` field in `PredictionContext`.

#### Scenario: Preferences included in LLM prediction prompt
- **WHEN** the predictive-preload feature initializes a prediction cycle
- **WHEN** the user has stored topic preferences
- **THEN** the system SHALL fetch the preference profile via `getTopicPreferences` message
- **THEN** the preference profile SHALL be included in the LLM prediction prompt as a JSON field
- **THEN** the LLM system prompt SHALL instruct the model to consider user topic interests

#### Scenario: Graceful degradation without preferences
- **WHEN** the predictive-preload feature initializes a prediction cycle
- **WHEN** the preference fetch fails or returns an empty profile
- **THEN** the system SHALL proceed with prediction without preferences
- **THEN** the `topicPreferences` field SHALL be omitted or empty in the prompt

### Requirement: No post-hoc confidence boosting
The Predictor SHALL NOT apply any post-hoc confidence score adjustments. Confidence scores from the LLM SHALL be used directly after deduplication and clamping to [0, 1].

#### Scenario: Predictions use raw LLM confidence
- **WHEN** the LLM returns predictions with confidence scores
- **THEN** the Predictor SHALL filter out the current URL
- **THEN** the Predictor SHALL deduplicate by URL (keeping highest confidence)
- **THEN** the Predictor SHALL clamp confidence to [0, 1]
- **THEN** the Predictor SHALL sort by confidence descending and cap at 3 results
- **THEN** no additional boosting SHALL be applied based on outgoing links or history

#### Scenario: No history dependency in Predictor
- **WHEN** the Predictor is constructed
- **THEN** `PredictorDeps` SHALL NOT include a `getHistory` method
- **THEN** no history-based boosting logic SHALL exist in the predict method

### Requirement: Real page content for pre-summarization
The pre-summarizer SHALL fetch actual page content via a background tab instead of guessing content from URL patterns. When page fetch fails, the system SHALL fall back to URL-based summarization.

#### Scenario: Pre-summarization with real page content
- **WHEN** a prediction has confidence above the summary threshold
- **THEN** the system SHALL request page content via `fetchPageViaTab` message
- **THEN** the fetched content SHALL be passed to the LLM for summarization
- **THEN** the summary SHALL reflect the actual page content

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
The predictive-preload feature SHALL emit engagement events when the user interacts with predictions, feeding back into the topic preference system.

#### Scenario: Navigate emits positive engagement
- **WHEN** the user accepts a prediction and navigates to the suggested page (via "Open Up Next")
- **THEN** the system SHALL emit a positive engagement event via `bufferEngagementEvent` message
- **THEN** the event SHALL include the prediction's topics and URL

#### Scenario: Dismiss emits negative engagement
- **WHEN** the user dismisses a prediction bubble
- **THEN** the system SHALL emit a negative engagement event via `bufferEngagementEvent` message
- **THEN** the event SHALL include the prediction's topics and URL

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
