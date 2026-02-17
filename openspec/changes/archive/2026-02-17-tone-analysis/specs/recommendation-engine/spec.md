## MODIFIED Requirements

### Requirement: Stage 2 — Relevance scoring without LLM
Stage 2 SHALL score each candidate using computed metrics only. The relevance score SHALL be derived from the VectorStore: call `scoreTopics(candidate.topics)` which delegates to embedding + `vectorStore.score()` via the RPC layer, and normalize from [-1, 1] to [0, 1] via `(score + 1) / 2`. The scoring formula SHALL be `totalScore = 0.40 × relevanceScore + 0.20 × recencyScore + 0.20 × engagementPrediction + 0.20 × toneScore`. No LLM calls SHALL be made during scoring. The `ScoredCandidate.llmScore` field SHALL be retained at value `0` for backward compatibility. A new `ScoredCandidate.toneScore` field SHALL contain the tone match score. `ScorerDeps` SHALL require `scoreTopics: (topics: string[]) => Promise<number>` and `computeToneScore: (candidate: Candidate) => Promise<number>`.

#### Scenario: Candidates are scored using VectorStore relevance and tone
- **WHEN** Stage 2 processes a candidate
- **THEN** it SHALL call `scoreTopics(candidate.topics)` which delegates to embedding + VectorStore scoring via the RPC layer
- **THEN** it SHALL normalize the returned [-1, 1] score to [0, 1] via `(score + 1) / 2`
- **THEN** it SHALL call `computeToneScore(candidate)` which returns a value in [-1, 1]
- **THEN** it SHALL compute: relevance score (VectorStore, weight 0.40), recency score (exponential decay with 24h half-life, weight 0.20), engagement prediction (based on historical dwell time, weight 0.20), and tone score (preference match, weight 0.20)

#### Scenario: Cold start relevance defaults to 0.5
- **WHEN** the VectorStore is empty
- **THEN** `vectorStore.score()` SHALL return 0
- **THEN** the relevance component SHALL be `(0 + 1) / 2 = 0.5`

#### Scenario: No LLM calls during scoring
- **WHEN** Stage 2 scores candidates
- **THEN** `ScorerDeps` SHALL NOT include a `getUserEmbedding` method
- **THEN** `ScorerDeps` SHALL include `scoreTopics: (topics: string[]) => Promise<number>`
- **THEN** `ScorerDeps` SHALL include `computeToneScore: (candidate: Candidate) => Promise<number>`
- **THEN** zero `requestCompletion` or LLM API calls SHALL be made
- **THEN** `ScoredCandidate.llmScore` SHALL be set to `0` for all candidates

#### Scenario: Tone score defaults to 0 when no data available
- **WHEN** `computeToneScore` is called for a candidate with no emotions field
- **THEN** it SHALL return 0
- **WHEN** `computeToneScore` is called and tone preferences are empty
- **THEN** it SHALL return 0
- **THEN** the total score SHALL remain valid: `0.40r + 0.20rec + 0.20eng + 0`

#### Scenario: Tone mismatch actively penalizes candidates
- **WHEN** a candidate's emotion profile opposes the user's learned preferences
- **THEN** `computeToneScore` SHALL return a negative value (range [-1, 1])
- **THEN** the negative tone contribution SHALL reduce the candidate's total score

#### Scenario: Pipeline is checkpointed after each batch
- **WHEN** a scoring batch completes
- **THEN** the results SHALL be checkpointed to the job queue with the current `SCORER_VERSION`
- **THEN** if the offscreen document is destroyed, scoring SHALL resume from the last completed batch

#### Scenario: Backward-compatible ScoredCandidate interface
- **WHEN** a `ScoredCandidate` is produced by the scorer
- **THEN** it SHALL include the `llmScore` field with value `0`
- **THEN** it SHALL include the `toneScore` field with the computed tone match value
- **THEN** consumers reading `llmScore` SHALL receive `0` without errors

### Requirement: Scorer checkpoint version invalidation
The scorer SHALL include a version constant to invalidate stale checkpoints when the scoring formula changes. Checkpoints saved with a previous scorer version SHALL be discarded on load. `SCORER_VERSION` SHALL be `3`.

#### Scenario: Stale checkpoint discarded on version mismatch
- **WHEN** the scorer loads a checkpoint from storage
- **WHEN** the checkpoint's scorer version does not match the current `SCORER_VERSION` (3)
- **THEN** the checkpoint SHALL be discarded
- **THEN** scoring SHALL restart from scratch for that batch

#### Scenario: Current-version checkpoint loaded normally
- **WHEN** the scorer loads a checkpoint from storage
- **WHEN** the checkpoint's scorer version matches the current `SCORER_VERSION` (3)
- **THEN** the checkpoint SHALL be loaded and scoring SHALL resume from the last completed batch

#### Scenario: No checkpoint exists
- **WHEN** no checkpoint exists in storage
- **THEN** the scorer SHALL start fresh without errors

## ADDED Requirements

### Requirement: Candidate emotion data passthrough
The `HistoryEntry` and `Candidate` interfaces SHALL include an optional `emotions` field to carry pre-computed emotion data through the pipeline.

#### Scenario: HistoryEntry with emotions passes through to Candidate
- **WHEN** a HistoryEntry has `emotions: Record<string, number>`
- **THEN** the CandidateGenerator SHALL copy the `emotions` field to the resulting Candidate

#### Scenario: HistoryEntry without emotions produces Candidate with undefined emotions
- **WHEN** a HistoryEntry does not have an `emotions` field
- **THEN** the resulting Candidate SHALL have `emotions` as `undefined`

#### Scenario: Existing code remains backward compatible
- **WHEN** existing code creates HistoryEntry or Candidate objects without an `emotions` field
- **THEN** compilation SHALL succeed (the field is optional)
