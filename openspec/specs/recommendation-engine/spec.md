## ADDED Requirements

### Requirement: Three-stage recommendation pipeline
The recommendation engine SHALL implement a 3-stage pipeline: candidate generation (fast, no LLM), scoring (computed metrics only, no LLM), and filtering/ranking (fast, no LLM). The pipeline SHALL run in the offscreen document. Candidate generation SHALL use VectorStore similarity for out-of-network and trending content filtering instead of sparse cosine similarity against a user embedding.

#### Scenario: Out-of-network candidates use VectorStore similarity
- **WHEN** Stage 1 runs
- **THEN** it SHALL call `scoreTopics(candidate.topics)` for relevance (delegates to embedding + VectorStore via RPC)
- **THEN** it SHALL NOT use sparse `getUserEmbedding()` for candidate filtering

#### Scenario: Trending content filtered by VectorStore similarity
- **WHEN** Stage 1 filters trending content for relevance
- **THEN** it SHALL call `scoreTopics(item.topics)` for filtering (delegates to embedding + VectorStore via RPC)
- **THEN** items below a similarity threshold (0.35) SHALL be excluded
- **THEN** sparse `cosineSimilarity()` SHALL NOT be used

#### Scenario: Pipeline produces ranked recommendations
- **WHEN** a recommendation request is made with a browsing context
- **THEN** Stage 1 SHALL generate 100-500 candidate pages
- **THEN** Stage 2 SHALL score candidates using VectorStore relevance, recency, and engagement metrics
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

### Requirement: Stage 2 — Relevance scoring without LLM
Stage 2 SHALL score each candidate using computed metrics only. The relevance score SHALL be derived from the VectorStore: call `scoreTopics(candidate.topics)` which delegates to embedding + `vectorStore.score()` via the RPC layer, and normalize from [-1, 1] to [0, 1] via `(score + 1) / 2`. The scoring formula SHALL be `totalScore = 0.5 × relevanceScore + 0.25 × recencyScore + 0.25 × engagementPrediction`. No LLM calls SHALL be made during scoring. The `ScoredCandidate.llmScore` field SHALL be retained at value `0` for backward compatibility. `ScorerDeps` SHALL require `scoreTopics: (topics: string[]) => Promise<number>` instead of `getUserEmbedding`.

#### Scenario: Candidates are scored using VectorStore relevance
- **WHEN** Stage 2 processes a candidate
- **THEN** it SHALL call `scoreTopics(candidate.topics)` which delegates to embedding + VectorStore scoring via the RPC layer
- **THEN** it SHALL normalize the returned [-1, 1] score to [0, 1] via `(score + 1) / 2`
- **THEN** it SHALL compute: relevance score (VectorStore, weight 0.5), recency score (exponential decay with 24h half-life, weight 0.25), and engagement prediction (based on historical dwell time, weight 0.25)

#### Scenario: Cold start relevance defaults to 0.5
- **WHEN** the VectorStore is empty
- **THEN** `vectorStore.score()` SHALL return 0
- **THEN** the relevance component SHALL be `(0 + 1) / 2 = 0.5`

#### Scenario: No LLM calls during scoring
- **WHEN** Stage 2 scores candidates
- **THEN** `ScorerDeps` SHALL NOT include a `getUserEmbedding` method
- **THEN** `ScorerDeps` SHALL include `scoreTopics: (topics: string[]) => Promise<number>`
- **THEN** zero `requestCompletion` or LLM API calls SHALL be made
- **THEN** `ScoredCandidate.llmScore` SHALL be set to `0` for all candidates

#### Scenario: Pipeline is checkpointed after each batch
- **WHEN** a scoring batch completes
- **THEN** the results SHALL be checkpointed to the job queue with the current `SCORER_VERSION`
- **THEN** if the offscreen document is destroyed, scoring SHALL resume from the last completed batch

#### Scenario: Backward-compatible ScoredCandidate interface
- **WHEN** a `ScoredCandidate` is produced by the scorer
- **THEN** it SHALL include the `llmScore` field with value `0`
- **THEN** consumers reading `llmScore` SHALL receive `0` without errors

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

### Requirement: Scorer checkpoint version invalidation
The scorer SHALL include a version constant to invalidate stale checkpoints when the scoring formula changes. Checkpoints saved with a previous scorer version SHALL be discarded on load.

#### Scenario: Stale checkpoint discarded on version mismatch
- **WHEN** the scorer loads a checkpoint from storage
- **WHEN** the checkpoint's scorer version does not match the current `SCORER_VERSION`
- **THEN** the checkpoint SHALL be discarded
- **THEN** scoring SHALL restart from scratch for that batch

#### Scenario: Current-version checkpoint loaded normally
- **WHEN** the scorer loads a checkpoint from storage
- **WHEN** the checkpoint's scorer version matches the current `SCORER_VERSION`
- **THEN** the checkpoint SHALL be loaded and scoring SHALL resume from the last completed batch

#### Scenario: No checkpoint exists
- **WHEN** no checkpoint exists in storage
- **THEN** the scorer SHALL start fresh without errors

### Requirement: Domain whitelist enforcement in recommendations
The recommendation engine SHALL only recommend pages from whitelisted domains or domains not yet evaluated (for discovery). Pages from explicitly blacklisted domains SHALL never appear.

#### Scenario: Blacklisted domain pages are excluded
- **WHEN** a candidate page is from a domain the user has explicitly removed from the whitelist
- **THEN** that candidate SHALL be excluded from results regardless of its score
