## ADDED Requirements

### Requirement: Visual badge injection on link-heavy pages
The content script SHALL inject color-coded relevance badges next to links on pages with high link density (e.g., Hacker News, Google Search results, Reddit). Badges SHALL indicate how relevant each link is to the user's active project goals.

#### Scenario: Badges appear on detected link-heavy pages
- **WHEN** the user is on a whitelisted page with >10 links in the main content area
- **THEN** the system SHALL inject a small colored badge next to each link inside the Shadow DOM

#### Scenario: Badges only appear on qualifying link-list pages
- **WHEN** the page has fewer than 10 links in the main content area
- **THEN** no badges SHALL be injected (page is not a link-list type)

### Requirement: Color-coded relevance labels based on active project goals
Each badge SHALL be colored green (highly relevant), yellow (moderately relevant), or red (not relevant) based on the link's predicted relevance to the user's current research goals inferred from the user embedding and recent browsing context.

#### Scenario: Green badge for highly relevant links
- **WHEN** a link's topic relevance score is ≥0.7
- **THEN** the badge SHALL be green

#### Scenario: Yellow badge for moderately relevant links
- **WHEN** a link's topic relevance score is ≥0.4 and <0.7
- **THEN** the badge SHALL be yellow

#### Scenario: Red badge for irrelevant links
- **WHEN** a link's topic relevance score is <0.4
- **THEN** the badge SHALL be red

#### Scenario: Badge tooltip shows relevance reason
- **WHEN** the user hovers over a badge
- **THEN** a tooltip SHALL appear explaining the relevance assessment (e.g., "Matches your research on distributed systems")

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
