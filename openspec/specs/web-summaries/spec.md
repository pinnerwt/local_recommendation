## ADDED Requirements

### Requirement: Multi-source topic summarization triggered by search queries
The system SHALL detect when the user performs a web search and automatically summarize the top results into a consolidated brief. Summarization SHALL combine content from multiple sources into a coherent topic overview.

#### Scenario: Search query triggers summarization
- **WHEN** the user performs a search on a supported search engine (Google, Bing, DuckDuckGo)
- **WHEN** the search domain is whitelisted
- **THEN** the system SHALL extract the search query
- **THEN** the system SHALL fetch and extract content from the top 5 search results
- **THEN** the LLM SHALL generate a consolidated summary with citations

#### Scenario: Summary includes citations to source pages
- **WHEN** the summary is generated
- **THEN** each bullet point or claim SHALL include a citation reference (e.g., `[1]`, `[2]`)
- **THEN** citation references SHALL link to the original source URL

### Requirement: "Live Thread" UI bar injected at top of search results
The content script SHALL inject a "Live Thread" UI component at the top of search result pages, displaying the multi-source summary as a collapsible panel.

#### Scenario: Live Thread appears on search result pages
- **WHEN** a search result page loads on a whitelisted search engine domain
- **THEN** a "Live Thread" bar SHALL be injected at the top of the results area inside the Shadow DOM
- **THEN** the bar SHALL initially display in a collapsed state showing the query and a "View Summary" button

#### Scenario: Expanding the Live Thread shows full summary
- **WHEN** the user clicks "View Summary"
- **THEN** the panel SHALL expand to show bullet-point summaries with source citations
- **THEN** the summary SHALL stream in progressively if still being generated

#### Scenario: Live Thread shows loading state during generation
- **WHEN** the summary is being generated
- **THEN** the Live Thread SHALL display a loading indicator with "Analyzing sources..."
- **THEN** bullets SHALL appear incrementally as the LLM streams the response

#### Scenario: Live Thread is contained in Shadow DOM
- **WHEN** the Live Thread is rendered
- **THEN** it SHALL be mounted inside the content script's Shadow DOM
- **THEN** its styles SHALL NOT leak into the search engine's page styles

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
