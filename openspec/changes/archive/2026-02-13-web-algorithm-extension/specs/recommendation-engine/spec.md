## ADDED Requirements

### Requirement: Three-stage recommendation pipeline
The recommendation engine SHALL implement a 3-stage pipeline: candidate generation (fast, no LLM), scoring (LLM-assisted), and filtering/ranking (fast, no LLM). The pipeline SHALL run in the offscreen document.

#### Scenario: Pipeline produces ranked recommendations
- **WHEN** a recommendation request is made with a browsing context
- **THEN** Stage 1 SHALL generate 100-500 candidate pages
- **THEN** Stage 2 SHALL score candidates using LLM-assisted relevance analysis
- **THEN** Stage 3 SHALL filter and rank the scored candidates
- **THEN** the pipeline SHALL return a ranked list of recommended pages

### Requirement: Stage 1 — Candidate generation from multiple sources
Candidate generation SHALL pull from three source categories without making LLM calls: in-network (browsing history, bookmarks, frequently visited), out-of-network (content-similar pages via user embedding), and trending (time-sensitive content matching user interests).

#### Scenario: In-network candidates include recent history
- **WHEN** Stage 1 runs
- **THEN** it SHALL query recent browsing history (last 7 days) for pages with positive engagement signals (dwell time >30s, scroll depth >50%)

#### Scenario: Out-of-network candidates use embedding similarity
- **WHEN** Stage 1 runs
- **THEN** it SHALL identify pages similar to the user's topic embedding that are NOT in browsing history

#### Scenario: Candidate pool size is bounded
- **WHEN** Stage 1 completes
- **THEN** the candidate pool SHALL contain between 100 and 500 candidates
- **THEN** if fewer than 100 qualify, the pool SHALL be padded with trending content

### Requirement: Stage 2 — LLM-assisted relevance scoring
Stage 2 SHALL score each candidate using a combination of computed metrics and LLM semantic scoring. LLM calls SHALL be batched (10-20 candidates per call) to minimize round-trips.

#### Scenario: Candidates are scored on multiple dimensions
- **WHEN** Stage 2 processes a candidate
- **THEN** it SHALL compute: relevance score (cosine similarity to user embedding), recency score (exponential decay with 24h half-life), and engagement prediction (based on historical dwell time for similar content)

#### Scenario: LLM scoring is batched
- **WHEN** Stage 2 needs semantic scores
- **THEN** it SHALL batch 10-20 candidates per LLM call
- **THEN** the LLM SHALL return a relevance score (0-1) for each candidate in the batch

#### Scenario: Pipeline is checkpointed after each batch
- **WHEN** a scoring batch completes
- **THEN** the results SHALL be checkpointed to the job queue
- **THEN** if the offscreen document is destroyed, scoring SHALL resume from the last completed batch

### Requirement: Stage 3 — Filtering with diversity and fatigue controls
Stage 3 SHALL apply post-scoring filters: diversity discount (penalize same-domain clustering), feedback fatigue (penalize content similar to negatively-rated items), and explore/exploit balancing.

#### Scenario: Diversity discount prevents domain clustering
- **WHEN** multiple candidates are from the same domain
- **THEN** the system SHALL apply an exponential position-based penalty (decay=0.5, floor=0.25) — the first result from a domain gets full score, subsequent results get 50%, 25%, 25%...

#### Scenario: Feedback fatigue penalizes rejected content patterns
- **WHEN** a candidate is similar to content the user has negatively rated
- **THEN** the system SHALL apply a fatigue penalty
- **THEN** the penalty SHALL recover over 30 days

#### Scenario: Explore/exploit ratio is 70/30
- **WHEN** the final recommendation list is assembled
- **THEN** 70% of slots SHALL be filled with highest-scoring familiar content
- **THEN** 30% of slots SHALL be filled with novel/exploratory content the user hasn't seen before

### Requirement: Domain whitelist enforcement in recommendations
The recommendation engine SHALL only recommend pages from whitelisted domains or domains not yet evaluated (for discovery). Pages from explicitly blacklisted domains SHALL never appear.

#### Scenario: Blacklisted domain pages are excluded
- **WHEN** a candidate page is from a domain the user has explicitly removed from the whitelist
- **THEN** that candidate SHALL be excluded from results regardless of its score
