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
Badge relevance scores SHALL be computed in two phases: (1) numeric scoring via VectorStore — embed each link's text, query `vectorStore.score(linkEmbedding)`, normalize from [-1, 1] to [0, 1] via `(score + 1) / 2`; (2) reason generation via LLM — for links above a display threshold, call the LLM with a lighter prompt to generate only the reason text. Scores and reasons SHALL be cached independently per URL.

#### Scenario: Links are scored via VectorStore
- **WHEN** a link-heavy page loads with uncached links
- **THEN** the system SHALL embed each link's text via `embedTexts`
- **THEN** the system SHALL call `vectorStore.score(linkEmbedding)` for each link
- **THEN** the numeric score SHALL be normalized to [0, 1] via `(score + 1) / 2`
- **THEN** no LLM call SHALL be made for numeric scoring

#### Scenario: Reasons generated via LLM for qualifying links
- **WHEN** a link's VectorStore score exceeds the display threshold
- **THEN** the system SHALL call the LLM with a lighter prompt to generate a reason string
- **THEN** the prompt SHALL include the VectorStore score and matched preference labels as context
- **THEN** the reason SHALL reference the user's interests (e.g., "High relevance to your React project")

#### Scenario: Cold start produces zero scores
- **WHEN** the VectorStore is empty
- **THEN** all link scores SHALL be 0 (mapping to [0, 1] → 0.5 after normalization)
- **THEN** badge colors SHALL reflect the neutral score

#### Scenario: Scored links are cached independently
- **WHEN** a link has been scored
- **THEN** the VectorStore-derived score SHALL be cached with the URL as key
- **THEN** the LLM-derived reason SHALL be cached separately with the URL as key
- **THEN** subsequent encounters of the same URL SHALL use cached values without new VectorStore or LLM calls

#### Scenario: Badges render progressively as scores arrive
- **WHEN** VectorStore scores are computed (fast, local)
- **THEN** badges SHALL appear with score-based colors immediately
- **THEN** reason text SHALL appear progressively as LLM responses return
- **THEN** links without reasons yet SHALL show a score-only badge

#### Scenario: ScoringDeps interface updated
- **WHEN** the scoring module is initialized
- **THEN** `ScoringDeps` SHALL include `scoreText: (text: string) => Promise<number>` which delegates to embedding + VectorStore scoring via the `scoreTopics` RPC handler
- **THEN** `ScoringDeps` SHALL include `generateReasons` for LLM reason generation
- **THEN** `ScoringDeps` SHALL still include `cacheGet` and `cachePut`
- **THEN** `ScoringDeps` SHALL NOT include the original `batchScore` that combined scoring and reasoning
