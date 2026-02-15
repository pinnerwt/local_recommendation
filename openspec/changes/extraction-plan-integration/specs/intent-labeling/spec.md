## MODIFIED Requirements

### Requirement: Visual badge injection on link-heavy pages
The content script SHALL inject color-coded relevance badges next to links on pages with high link density (e.g., Hacker News, Google Search results, Reddit). Badges SHALL indicate how relevant each link is to the user's active project goals. Link selection SHALL use the domain's `ExtractionPlan.primaryLinkSelector` when available, falling back to semantic HTML filtering when no plan exists.

#### Scenario: Badges appear on detected link-heavy pages using ExtractionPlan
- **WHEN** the user is on a whitelisted page with >10 primary content links
- **WHEN** an `ExtractionPlan` with `primaryLinkSelector` is available for the domain
- **THEN** the system SHALL use `document.querySelectorAll(plan.primaryLinkSelector)` to select links for badge injection
- **THEN** badges SHALL be injected next to each matched link inside the Shadow DOM

#### Scenario: Fallback to semantic HTML filtering when no plan exists
- **WHEN** the user is on a whitelisted page with >10 links
- **WHEN** no `ExtractionPlan` exists for the domain (or the plan lacks `primaryLinkSelector`)
- **THEN** the system SHALL fall back to filtering links by `anchor.closest('main, article, [role="main"], #content, .content, .main-content')`
- **THEN** badges SHALL be injected next to each link that passes the semantic filter

#### Scenario: Badges only appear on qualifying link-list pages
- **WHEN** the page has fewer than 10 primary content links (via plan selector or fallback filter)
- **THEN** no badges SHALL be injected (page is not a link-list type)

### Requirement: Relevance scoring uses LLM with caching
Badge relevance scores SHALL be computed by the LLM in batched calls, with results cached per URL to avoid redundant scoring. The LLM scoring prompt SHALL include the user's current research context derived from page topics so that scores reflect project-specific relevance rather than generic relevance.

#### Scenario: Links are scored in batches
- **WHEN** a link-heavy page loads
- **THEN** the system SHALL batch all link URLs and titles (10-20 per batch) and send them to the LLM for relevance scoring

#### Scenario: Scoring prompt includes user research context
- **WHEN** a batch of links is sent to the LLM for scoring
- **THEN** the system prompt SHALL include the user's current research topics extracted from the page content
- **THEN** the prompt SHALL instruct the LLM to score relevance against those specific topics
- **THEN** the returned reasons SHALL reference the user's research context

#### Scenario: Scored links are cached
- **WHEN** a link has been scored
- **THEN** the score SHALL be cached with the URL as key
- **THEN** subsequent encounters of the same URL SHALL use the cached score without an LLM call

#### Scenario: Badges render progressively as scores arrive
- **WHEN** scores are computed in batches
- **THEN** badges SHALL appear progressively as each batch returns results
- **THEN** links without scores yet SHALL show a neutral grey badge
