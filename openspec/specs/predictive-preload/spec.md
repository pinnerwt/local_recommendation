## ADDED Requirements

### Requirement: Context-aware next-page prediction
The system SHALL predict the user's likely next page based on current page content, user browsing history, and the user embedding. Predictions SHALL be generated via LLM analysis of the current context.

#### Scenario: Prediction is generated on whitelisted page load
- **WHEN** the user loads a page on a whitelisted domain
- **THEN** the system SHALL analyze the current page content, outgoing links, and user history
- **THEN** the system SHALL predict 1-3 likely next pages with confidence scores

#### Scenario: Prediction updates when user scrolls to new sections
- **WHEN** the user scrolls past 50% of the page
- **THEN** the system SHALL re-evaluate predictions based on the sections the user has engaged with

### Requirement: Pre-summarization of predicted destinations
The system SHALL pre-fetch and summarize predicted destination pages before the user navigates, so summaries are instantly available.

#### Scenario: Predicted page is pre-summarized
- **WHEN** a page is predicted with confidence >0.6
- **THEN** the system SHALL fetch the predicted URL in the background
- **THEN** the system SHALL extract and summarize its content using the LLM
- **THEN** the summary SHALL be cached for instant display

#### Scenario: Pre-summarization respects rate limits
- **WHEN** more than 3 pages are predicted simultaneously
- **THEN** only the top 3 by confidence SHALL be pre-summarized
- **THEN** lower-confidence predictions SHALL be queued

### Requirement: "Up Next" bubble UI overlay
The content script SHALL render an "Up Next" floating bubble on whitelisted pages showing the top predicted next page with its pre-generated summary.

#### Scenario: Bubble appears with prediction
- **WHEN** a next-page prediction is available with confidence >0.6
- **THEN** the content script SHALL render a floating bubble in the bottom-right corner inside the Shadow DOM
- **THEN** the bubble SHALL display the predicted page title and a 1-2 sentence summary

#### Scenario: Clicking the bubble navigates to the predicted page
- **WHEN** the user clicks the "Up Next" bubble
- **THEN** the browser SHALL navigate to the predicted URL in the current tab

#### Scenario: Bubble can be dismissed
- **WHEN** the user dismisses the bubble (click X or swipe)
- **THEN** the bubble SHALL hide for the remainder of the current page session
- **THEN** the dismissal SHALL be recorded as a negative feedback signal

#### Scenario: Bubble does not interfere with page content
- **WHEN** the bubble is rendered
- **THEN** it SHALL be contained within a Shadow DOM to prevent style conflicts
- **THEN** it SHALL be positioned with a fixed overlay that does not shift page layout

### Requirement: Mount function wires prediction pipeline to real dependencies
The predictive-preload feature module `mount()` SHALL instantiate `Predictor` and `PreSummarizer` with real dependency implementations and trigger the prediction-to-display pipeline on page load.

#### Scenario: Predictor is instantiated with LLM bridge on mount
- **WHEN** the predictive-preload feature mounts on a whitelisted page
- **THEN** `mount()` SHALL create a `Predictor` instance with `llmPredict` wired to `sendMessage('requestCompletion', ...)` using featureId `'predictive-preload'`
- **THEN** `mount()` SHALL create a `PreSummarizer` instance with `llmSummarize` wired to `sendMessage('requestCompletion', ...)`

#### Scenario: Prediction pipeline runs on page load
- **WHEN** the feature mounts successfully
- **THEN** the system SHALL extract page context (current URL, title, outgoing links, page topics) from the DOM
- **THEN** the system SHALL call `Predictor.predict(context)` to obtain predictions
- **THEN** the system SHALL call `PreSummarizer.preSummarize(predictions)` to obtain summaries
- **THEN** the system SHALL call `controller.show(topPrediction, topSummary)` to display the bubble

#### Scenario: PreSummarizer cache is wired to in-memory storage
- **WHEN** `PreSummarizer` is instantiated
- **THEN** `cacheGet` and `cachePut` SHALL use an in-memory `Map` scoped to the current page session
- **THEN** cached summaries SHALL be reused without additional LLM calls

#### Scenario: Bubble renders when prediction arrives
- **WHEN** `controller.show()` is called with a valid prediction and summary
- **THEN** the bubble element SHALL become visible with the prediction title and summary text
- **THEN** `renderBubble()` SHALL update the DOM to reflect the controller state

#### Scenario: Pipeline failure does not break the page
- **WHEN** the LLM call fails or returns invalid data
- **THEN** the bubble SHALL remain hidden
- **THEN** no error SHALL propagate to the page console
