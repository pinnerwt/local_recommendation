## ADDED Requirements

### Requirement: Mount function wires summarization pipeline to real dependencies
The web-summaries feature module `mount()` SHALL instantiate the summarization pipeline with real dependency implementations and trigger summarization when a search query is detected.

#### Scenario: Summarizer is wired with LLM bridge on mount
- **WHEN** the web-summaries feature mounts on a search engine page
- **THEN** `mount()` SHALL create `SummarizerDeps` with `llmSummarize` wired to `sendMessage('requestCompletion', ...)` using featureId `'web-summaries'`

#### Scenario: Search result URLs are extracted from the DOM
- **WHEN** the feature activates on a search results page
- **THEN** `fetchResults` SHALL extract result URLs and titles from the search engine DOM (Google, Bing, or DuckDuckGo result links)
- **THEN** the extracted results SHALL be passed to the summarizer

#### Scenario: Summarization triggers on View Summary click
- **WHEN** the user clicks the "View Summary" button
- **THEN** the system SHALL call `summarizeQuery(query, deps)` with the detected search query
- **THEN** the LiveThread SHALL transition to loading state showing "Analyzing sources..."
- **THEN** on completion, the LiveThread SHALL display bullet-point summaries with citations

#### Scenario: Content extraction uses LLM-based summarization
- **WHEN** `extractContent` is called for a search result URL
- **THEN** the system SHALL send the URL and title to the LLM via `sendMessage('requestCompletion', ...)` for summarization
- **THEN** the LLM response SHALL be used as the extracted content

#### Scenario: Summarization failure shows error in LiveThread
- **WHEN** the LLM call fails during summarization
- **THEN** the LiveThread SHALL display an error message
- **THEN** the "View Summary" button SHALL remain functional for retry
