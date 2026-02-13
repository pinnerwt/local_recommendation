## ADDED Requirements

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
