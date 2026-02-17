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

#### Scenario: Badge tooltip shows static percentage relevance
- **WHEN** a badge is displayed for a link with score ≥ 0.5
- **THEN** the tooltip SHALL read `"High relevance (N%)"` where N is `Math.round(score × 100)`
- **WHEN** a badge is displayed for a link with score ≥ 0.2 and < 0.5
- **THEN** the tooltip SHALL read `"Moderate relevance (N%)"` where N is `Math.round(score × 100)`

#### Scenario: getBadgeTooltip takes only score parameter
- **WHEN** `getBadgeTooltip(score)` is called
- **THEN** it SHALL accept a single `score: number` parameter
- **THEN** it SHALL NOT accept a `reason: string` parameter
- **THEN** it SHALL return a percentage-formatted tooltip string

#### Scenario: showYellowBadges setting read once at mount time
- **WHEN** the intent-labeling feature mounts on a page
- **THEN** the system SHALL read the `showYellowBadges` setting via `sendMessage('getSettings')` before starting the scoring pipeline
- **THEN** the setting value SHALL be captured and used for the lifetime of that page
- **THEN** changes to the setting SHALL NOT affect already-loaded pages (reload required)

### Requirement: Relevance scoring uses VectorStore with caching
Badge relevance scores SHALL be computed via VectorStore — embed each link's text, query `vectorStore.score(linkEmbedding)`, return the raw score in [-1, 1] without normalization. Scores SHALL be cached per URL. No LLM call SHALL be made for reason generation.

#### Scenario: Links are scored via VectorStore without normalization
- **WHEN** a link-heavy page loads with uncached links
- **THEN** the system SHALL embed each link's text via `embedTexts`
- **THEN** the system SHALL call `vectorStore.score(linkEmbedding)` for each link
- **THEN** the raw score in [-1, 1] SHALL be passed through directly without normalization
- **THEN** no LLM call SHALL be made for numeric scoring

#### Scenario: No LLM call for reason generation
- **WHEN** a batch of links has been scored
- **THEN** the system SHALL NOT call an LLM to generate reason strings
- **THEN** each link SHALL receive a static reason string: `'Relevance score computed'`

#### Scenario: Cold start produces zero scores
- **WHEN** the VectorStore is empty
- **THEN** all link scores SHALL be 0 on the raw [-1, 1] scale
- **THEN** no badges SHALL be displayed (0 < 0.2 threshold)

#### Scenario: Scored links are cached independently
- **WHEN** a link has been scored
- **THEN** the raw VectorStore score SHALL be cached with the URL as key
- **THEN** the reason SHALL be the static string `'Relevance score computed'`
- **THEN** subsequent encounters of the same URL SHALL use cached values without new VectorStore calls

#### Scenario: Badges render progressively as batched scores arrive
- **WHEN** VectorStore scores are computed in batches
- **THEN** badges SHALL be injected progressively as each batch completes
- **THEN** only links with scores meeting the visibility threshold SHALL receive badges

#### Scenario: ScoringDeps interface simplified
- **WHEN** the scoring module is initialized
- **THEN** `ScoringDeps` SHALL include `scoreText: (text: string) => Promise<number>`
- **THEN** `ScoringDeps` SHALL include `cacheGet` and `cachePut`
- **THEN** `ScoringDeps` SHALL NOT include `generateReasons`
