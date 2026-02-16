## MODIFIED Requirements

### Requirement: Visual badge injection on link-heavy pages
The content script SHALL inject color-coded relevance badges next to links on pages with high link density (e.g., Hacker News, Google Search results, Reddit). Badges SHALL only be injected after scoring completes and only for links whose score meets the visibility threshold. Link selection SHALL use the domain's `ExtractionPlan.primaryLinkSelector` when available, falling back to semantic HTML filtering when no plan exists.

#### Scenario: Badges appear on detected link-heavy pages using ExtractionPlan
- **WHEN** the user is on a whitelisted page with >10 primary content links
- **WHEN** an `ExtractionPlan` with `primaryLinkSelector` is available for the domain
- **THEN** the system SHALL use `document.querySelectorAll(plan.primaryLinkSelector)` to select links for scoring
- **THEN** badges SHALL be injected next to each matched link only after its score is computed and meets the visibility threshold

#### Scenario: Fallback to semantic HTML filtering when no plan exists
- **WHEN** the user is on a whitelisted page with >10 links
- **WHEN** no `ExtractionPlan` exists for the domain (or the plan lacks `primaryLinkSelector`)
- **THEN** the system SHALL fall back to filtering links by `anchor.closest('main, article, [role="main"], #content, .content, .main-content')`
- **THEN** badges SHALL be injected next to each link that passes the semantic filter and meets the score threshold

#### Scenario: Badges only appear on qualifying link-list pages
- **WHEN** the page has fewer than 10 primary content links (via plan selector or fallback filter)
- **THEN** no badges SHALL be injected (page is not a link-list type)

#### Scenario: No badges injected before scoring completes
- **WHEN** a link-heavy page loads and scoring has not yet started or is in progress
- **THEN** no badge DOM elements SHALL exist in the page
- **THEN** the system SHALL NOT inject placeholder or pending badge elements

#### Scenario: Badge visibility gated by score threshold
- **WHEN** a link's score is computed
- **WHEN** the score is ≥ 0.5 on the raw [-1, 1] scale
- **THEN** a green badge SHALL be injected next to the link
- **WHEN** the score is ≥ 0.2 and < 0.5 on the raw [-1, 1] scale
- **WHEN** the `showYellowBadges` setting is enabled
- **THEN** a yellow badge SHALL be injected next to the link
- **WHEN** the score is ≥ 0.2 and < 0.5 on the raw [-1, 1] scale
- **WHEN** the `showYellowBadges` setting is disabled (default)
- **THEN** no badge SHALL be injected for that link
- **WHEN** the score is < 0.2 on the raw [-1, 1] scale
- **THEN** no badge SHALL be injected for that link regardless of settings

#### Scenario: Badge color type restricted to green and yellow
- **WHEN** the `BadgeColor` type is defined
- **THEN** it SHALL be `'green' | 'yellow'`
- **THEN** `getBadgeColor` SHALL return `BadgeColor | null` where `null` means below threshold
- **THEN** the hex map SHALL only contain entries for green (`#22c55e`) and yellow (`#eab308`)

#### Scenario: Badge tooltip shows qualitative relevance label
- **WHEN** a badge is displayed for a link with score ≥ 0.5
- **THEN** the tooltip SHALL read `'High relevance - {reason}'`
- **WHEN** a badge is displayed for a link with score ≥ 0.2 and < 0.5
- **THEN** the tooltip SHALL read `'Moderate relevance - {reason}'`

#### Scenario: showYellowBadges setting read once at mount time
- **WHEN** the intent-labeling feature mounts on a page
- **THEN** the system SHALL read the `showYellowBadges` setting via `sendMessage('getSettings')` before starting the scoring pipeline
- **THEN** the setting value SHALL be captured and used for the lifetime of that page
- **THEN** changes to the setting SHALL NOT affect already-loaded pages (reload required)

### Requirement: Relevance scoring uses VectorStore with caching
Badge relevance scores SHALL be computed in two phases: (1) numeric scoring via VectorStore — embed each link's text, query `vectorStore.score(linkEmbedding)`, return the raw score in [-1, 1] without normalization; (2) reason generation via LLM — for scored links, call the LLM with a lighter prompt to generate only the reason text. Scores and reasons SHALL be cached independently per URL.

#### Scenario: Links are scored via VectorStore without normalization
- **WHEN** a link-heavy page loads with uncached links
- **THEN** the system SHALL embed each link's text via `embedTexts`
- **THEN** the system SHALL call `vectorStore.score(linkEmbedding)` for each link
- **THEN** the raw score in [-1, 1] SHALL be passed through directly without normalization
- **THEN** no LLM call SHALL be made for numeric scoring

#### Scenario: Reasons generated via LLM for scored links
- **WHEN** a batch of links has been scored
- **THEN** the system SHALL call the LLM with a lighter prompt to generate a reason string for each link in the batch
- **THEN** the prompt SHALL include the link URL, text, and raw score as context
- **THEN** the reason SHALL reference the user's interests (e.g., "High relevance to your React project")

#### Scenario: Cold start produces zero scores
- **WHEN** the VectorStore is empty
- **THEN** all link scores SHALL be 0 on the raw [-1, 1] scale
- **THEN** no badges SHALL be displayed (0 < 0.2 threshold)

#### Scenario: Scored links are cached independently
- **WHEN** a link has been scored
- **THEN** the raw VectorStore score (not normalized) SHALL be cached with the URL as key
- **THEN** the LLM-derived reason SHALL be cached separately with the URL as key
- **THEN** subsequent encounters of the same URL SHALL use cached values without new VectorStore or LLM calls

#### Scenario: Badges render progressively as batched scores arrive
- **WHEN** VectorStore scores are computed in batches
- **THEN** badges SHALL be injected progressively as each batch completes
- **THEN** only links with scores meeting the visibility threshold SHALL receive badges
- **THEN** reason text SHALL appear in tooltips as LLM responses return

#### Scenario: ScoringDeps interface unchanged
- **WHEN** the scoring module is initialized
- **THEN** `ScoringDeps` SHALL include `scoreText: (text: string) => Promise<number>` which delegates to embedding + VectorStore scoring via the `scoreTopics` RPC handler
- **THEN** `ScoringDeps` SHALL include `generateReasons` for LLM reason generation
- **THEN** `ScoringDeps` SHALL still include `cacheGet` and `cachePut`
- **THEN** the `ScoringDeps` interface SHALL NOT be changed
