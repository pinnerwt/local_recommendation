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
