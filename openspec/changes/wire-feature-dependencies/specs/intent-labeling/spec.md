## MODIFIED Requirements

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
