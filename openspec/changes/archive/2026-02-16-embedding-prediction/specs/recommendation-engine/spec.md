## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Three-stage recommendation pipeline
The recommendation engine SHALL implement a 3-stage pipeline: candidate generation (fast, no LLM), scoring (computed metrics only, no LLM), and filtering/ranking (fast, no LLM). The pipeline SHALL run in the offscreen document.

#### Scenario: Pipeline produces ranked recommendations
- **WHEN** a recommendation request is made with a browsing context
- **THEN** Stage 1 SHALL generate 100-500 candidate pages
- **THEN** Stage 2 SHALL score candidates using computed relevance, recency, and engagement metrics
- **THEN** Stage 3 SHALL filter and rank the scored candidates
- **THEN** the pipeline SHALL return a ranked list of recommended pages

### Requirement: Stage 2 — Relevance scoring without LLM
Stage 2 SHALL score each candidate using computed metrics only. The scoring formula SHALL be `totalScore = 0.5 × relevanceScore + 0.25 × recencyScore + 0.25 × engagementPrediction`. No LLM calls SHALL be made during scoring. The `ScoredCandidate.llmScore` field SHALL be retained at value `0` for backward compatibility.

#### Scenario: Candidates are scored on three dimensions
- **WHEN** Stage 2 processes a candidate
- **THEN** it SHALL compute: relevance score (cosine similarity to user embedding, weight 0.5), recency score (exponential decay with 24h half-life, weight 0.25), and engagement prediction (based on historical dwell time for similar content, weight 0.25)

#### Scenario: No LLM calls during scoring
- **WHEN** Stage 2 scores candidates
- **THEN** `ScorerDeps` SHALL NOT include a `batchLlmScore` method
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
