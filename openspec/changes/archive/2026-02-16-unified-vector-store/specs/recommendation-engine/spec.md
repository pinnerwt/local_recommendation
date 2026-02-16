## MODIFIED Requirements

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
