## MODIFIED Requirements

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

### Requirement: Visual badge injection on link-heavy pages
The content script SHALL inject color-coded relevance badges next to links on pages with high link density. Badges SHALL only be injected after scoring completes and only for links whose score meets the visibility threshold.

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

#### Scenario: Badge color and threshold unchanged
- **WHEN** a link score is computed
- **THEN** score ≥ 0.5 SHALL produce a green badge
- **THEN** score ≥ 0.2 and < 0.5 SHALL produce a yellow badge (if `showYellowBadges` enabled)
- **THEN** score < 0.2 SHALL produce no badge
- **THEN** badge hex colors SHALL remain green (`#22c55e`) and yellow (`#eab308`)

## REMOVED Requirements

### Requirement: Reasons generated via LLM for scored links
**Reason**: The LLM call generates tooltip text that most users never read. The badge color (vector-similarity based) is the primary UX signal. Removing this call eliminates one LLM API call per link-heavy page load.
**Migration**: Tooltip now displays static percentage format `"High relevance (64%)"`. Remove `generateReasons` from `ScoringDeps` consumers. Remove `extractJsonFromLlm` and `splitIntoParagraphs` imports from intent-labeling index.
