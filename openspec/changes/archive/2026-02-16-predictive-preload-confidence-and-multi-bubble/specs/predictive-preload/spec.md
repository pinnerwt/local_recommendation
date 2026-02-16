## MODIFIED Requirements

### Requirement: No post-hoc confidence boosting
The Predictor SHALL NOT apply any post-hoc confidence score adjustments. Confidence scores from the LLM SHALL be used directly after deduplication and clamping to [-1, 1]. The LLM system prompt SHALL explicitly describe the [-1, 1] range with semantic meaning: -1 indicates the user dislikes the topic, 1 indicates high relevance.

#### Scenario: Predictions use raw LLM confidence
- **WHEN** the LLM returns predictions with confidence scores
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
- **WHEN** the LLM returns a prediction with confidence -0.5
- **THEN** the Predictor SHALL output confidence -0.5 (not clamped to 0)

#### Scenario: Confidence clamped at lower bound
- **WHEN** the LLM returns a prediction with confidence -2.0
- **THEN** the Predictor SHALL output confidence -1.0

#### Scenario: LLM prompt describes confidence range
- **WHEN** the prediction system prompt is constructed
- **THEN** the prompt SHALL contain explicit description of the [-1, 1] confidence range
- **THEN** the prompt SHALL describe -1 as "user dislikes this topic" and 1 as "highly relevant"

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

## ADDED Requirements

### Requirement: Multi-prediction bubble display
The Up Next bubble SHALL render a stacked list of 1-3 predictions with per-item controls. Each prediction item SHALL display the title, summary, an "Open" button, and a dismiss button.

#### Scenario: Bubble renders multiple predictions
- **WHEN** the prediction pipeline produces 2-3 predictions with summaries
- **THEN** the bubble SHALL render all predictions as a stacked vertical list
- **THEN** each item SHALL have a `[data-role="up-next-item"]` container
- **THEN** each item SHALL contain `[data-role="item-title"]`, `[data-role="item-summary"]`, `[data-role="item-open"]`, and `[data-role="item-dismiss"]` elements

#### Scenario: Single prediction renders correctly
- **WHEN** the prediction pipeline produces exactly 1 prediction with a summary
- **THEN** the bubble SHALL render 1 item with no empty slots or placeholder elements

#### Scenario: Zero predictions hides bubble
- **WHEN** the prediction pipeline produces 0 predictions with summaries
- **THEN** the bubble SHALL remain hidden

#### Scenario: Bubble controller state model
- **WHEN** the bubble controller is initialized
- **THEN** the state SHALL contain `items: BubbleItem[]` where each BubbleItem pairs a `Prediction` with a `summary` string
- **THEN** the `show()` method SHALL accept a `BubbleItem[]` array
- **THEN** the `navigate(url)` method SHALL identify the target item by URL
- **THEN** the `dismiss(url)` method SHALL remove the target item by URL

### Requirement: URL-based prediction-summary matching
Predictions SHALL be matched to their summaries by URL, not by array index. This ensures that when the pre-summarizer skips a prediction due to fetch failure, the remaining summaries are correctly paired with their predictions.

#### Scenario: Correct matching when all summaries succeed
- **WHEN** predictions [A, B] are returned and summaries for both succeed
- **THEN** prediction A SHALL be paired with summary A, and prediction B with summary B

#### Scenario: Correct matching when a summary fails
- **WHEN** predictions [A, B] are returned and the fetch for prediction A fails
- **THEN** only prediction B SHALL be displayed in the bubble with its correct summary
- **THEN** prediction A SHALL NOT appear (no summary available)
- **THEN** prediction B's summary SHALL NOT be incorrectly paired with prediction A's title

#### Scenario: No predictions with summaries
- **WHEN** all prediction fetches fail and no summaries are produced
- **THEN** the bubble SHALL remain hidden
