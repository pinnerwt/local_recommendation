## MODIFIED Requirements

### Requirement: Mount function wires summarization pipeline to real dependencies
The web-summaries feature module `mount()` SHALL instantiate the summarization pipeline with real dependency implementations and trigger summarization when a search query is detected. The feature SHALL accept an optional `ExtractionPlan` via the mount context and use its `primaryLinkSelector` to extract search result links instead of hardcoded per-engine selectors.

#### Scenario: Summarizer is wired with LLM bridge on mount
- **WHEN** the web-summaries feature mounts on a search engine page
- **THEN** `mount()` SHALL create `SummarizerDeps` with `llmSummarize` wired to `sendMessage('requestCompletion', ...)` using featureId `'web-summaries'`

#### Scenario: Search result URLs are extracted using ExtractionPlan
- **WHEN** the feature activates on a search results page
- **WHEN** an `ExtractionPlan` with `primaryLinkSelector` is available for the domain
- **THEN** `fetchResults` SHALL use `document.querySelectorAll(plan.primaryLinkSelector)` to extract result links
- **THEN** each matched `<a>` element's `href` and `textContent` SHALL be extracted as `{ url, title }`
- **THEN** only links with HTTP/HTTPS URLs SHALL be included
- **THEN** results SHALL be limited to the first 10 matches

#### Scenario: Fallback to generic link extraction when no plan exists
- **WHEN** the feature activates on a search results page
- **WHEN** no `ExtractionPlan` exists for the domain (or the plan lacks `primaryLinkSelector`)
- **THEN** `fetchResults` SHALL fall back to extracting all `<a href>` elements from the page
- **THEN** results SHALL be filtered to HTTP/HTTPS URLs and limited to the first 10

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

## REMOVED Requirements

### Requirement: Hardcoded per-engine search result selectors
**Reason**: Replaced by ExtractionPlan-driven extraction. Hardcoded selectors (`a:has(h3)` for Google, `.b_algo a` for Bing, `.result__a` for DuckDuckGo) are brittle and don't scale to other search engines or aggregator sites. The LLM generates appropriate selectors per domain via ExtractionPlan.
**Migration**: Search engines will receive auto-generated ExtractionPlans on first whitelisted visit. The `primaryLinkSelector` field replaces per-engine selectors. If the auto-generated selector is incorrect, users can edit it via the sidebar chat.
