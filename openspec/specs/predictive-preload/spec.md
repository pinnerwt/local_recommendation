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
