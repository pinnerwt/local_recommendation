## ADDED Requirements

### Requirement: Topic preference storage with signed weights
The system SHALL maintain a persistent store of topic preferences where each topic has a signed weight (positive = interested, negative = disinterested) alongside a dense embedding vector and model identifier. The store SHALL persist to IndexedDB and survive extension restarts. Weights SHALL be bounded to approximately [-1, 1] through EMA-based updates.

#### Scenario: Insert a new topic preference
- **WHEN** a topic is inserted with a weight (e.g., "AI model", +1.0)
- **THEN** the system SHALL embed the topic string into a 384-dim vector
- **THEN** the system SHALL store the topic, weight, embedding, modelId, and updatedAt timestamp
- **THEN** the record SHALL persist to IndexedDB

#### Scenario: Adjust weight on existing topic using direction-aware EMA
- **WHEN** `adjustWeight("AI model", -0.5)` is called and "AI model" exists with weight +1.0
- **THEN** the system SHALL determine the signal is opposing (negative delta against positive weight)
- **THEN** the system SHALL apply EMA with ALPHA_CHANGE (0.13): `newWeight = 0.13 * (-0.5) + (1 - 0.13) * 1.0`
- **THEN** the updatedAt timestamp SHALL be updated

#### Scenario: Reinforcing signal uses slow alpha
- **WHEN** `adjustWeight("AI model", +0.5)` is called and "AI model" exists with weight +0.3
- **THEN** the system SHALL determine the signal is reinforcing (positive delta on positive weight)
- **THEN** the system SHALL apply EMA with ALPHA_REINFORCE (0.048): `newWeight = 0.048 * 0.5 + (1 - 0.048) * 0.3`

#### Scenario: Adjust weight on non-existent topic creates it
- **WHEN** `adjustWeight("new topic", +0.3)` is called and "new topic" does not exist
- **THEN** the system SHALL insert "new topic" with weight +0.3
- **THEN** the topic SHALL be embedded and stored as a new record

#### Scenario: Retrieve full preference profile
- **WHEN** `getPreferenceProfile()` is called
- **THEN** the system SHALL return all topic → weight pairs as a `Record<string, number>`
- **THEN** the result SHALL include every stored topic with its current weight

#### Scenario: Empty store returns empty profile
- **WHEN** `getPreferenceProfile()` is called on an empty store
- **THEN** the system SHALL return an empty object `{}`

### Requirement: Embedding-based topic deduplication
The system SHALL deduplicate semantically equivalent topics by comparing their embedding vectors. Topics with cosine similarity greater than 0.95 SHALL be merged using direction-aware EMA: `alpha * newWeight + (1-alpha) * existingWeight`, where alpha is ALPHA_CHANGE (0.13) when the new weight opposes the existing weight direction, or ALPHA_REINFORCE (0.048) when reinforcing.

#### Scenario: Semantically identical topic merges with EMA
- **WHEN** "artificial intelligence" is inserted with weight +0.5
- **WHEN** "AI model" already exists with weight +1.0 and their embedding similarity is > 0.95
- **THEN** the system SHALL apply EMA merge: reinforcing (both positive), so `0.048 * 0.5 + (1 - 0.048) * 1.0 ≈ 0.976`
- **THEN** no new record SHALL be created

#### Scenario: Opposing merge uses fast alpha
- **WHEN** a semantically equivalent topic is inserted with weight -0.5
- **WHEN** the existing record has weight +1.0
- **THEN** the system SHALL apply EMA merge with ALPHA_CHANGE: `0.13 * (-0.5) + (1 - 0.13) * 1.0 ≈ 0.805`

#### Scenario: Dissimilar topic creates new entry
- **WHEN** "cooking" is inserted with weight +0.3
- **WHEN** the closest existing topic ("AI model") has similarity < 0.95
- **THEN** a new "cooking" record SHALL be created with weight +0.3 and its own embedding

### Requirement: Embedding-based topic scoring
The system SHALL score a list of candidate topics against stored preferences. Exact matches SHALL use the stored weight directly. Unknown topics SHALL be scored via weighted mean of the top-3 most similar stored topics.

#### Scenario: Exact match returns stored weight
- **WHEN** `score(["AI model"])` is called and "AI model" exists with weight +1.0
- **THEN** the score SHALL be +1.0

#### Scenario: Unknown topic scored via weighted mean of top-3 similar
- **WHEN** `score(["ML"])` is called and "ML" has no exact match
- **WHEN** the top-3 most similar stored topics by cosine similarity are found
- **THEN** the score SHALL be `Σ(similarity_i × weight_i) / K` where K = number of similar topics found (up to 3)

#### Scenario: Multiple topics summed
- **WHEN** `score(["AI model", "cooking"])` is called
- **THEN** the total score SHALL be the sum of individual topic scores

#### Scenario: Empty store returns zero
- **WHEN** `score(["anything"])` is called on an empty store
- **THEN** the score SHALL be 0

#### Scenario: Unknown topic with no similar stored topics returns zero
- **WHEN** `score(["completely novel topic"])` is called and no stored topics have meaningful similarity
- **THEN** the score SHALL be 0

### Requirement: Model change invalidation
The system SHALL store the embedding model identifier alongside each embedding vector. When the model changes, stale embeddings SHALL be invalidated while preserving topic names and weights.

#### Scenario: Model identifier matches — no action
- **WHEN** `invalidateOnModelChange("all-MiniLM-L6-v2")` is called
- **WHEN** all stored records have modelId "all-MiniLM-L6-v2"
- **THEN** no records SHALL be modified

#### Scenario: Model identifier differs — embeddings cleared
- **WHEN** `invalidateOnModelChange("new-model-v3")` is called
- **WHEN** stored records have modelId "all-MiniLM-L6-v2"
- **THEN** embedding vectors SHALL be cleared from all records
- **THEN** topic names and weights SHALL be preserved
- **THEN** embeddings SHALL be recomputed on next access

### Requirement: Direction-aware asymmetric EMA scoring
Weight updates SHALL use direction-aware asymmetric alpha values. ALPHA_CHANGE (0.13, ~5-day half-life equivalent) SHALL be used when a signal opposes the current weight direction. ALPHA_REINFORCE (0.048, ~14-day half-life equivalent) SHALL be used when a signal reinforces the current weight direction. This detects habit changes equally fast in both directions (positive→negative AND negative→positive).

#### Scenario: Weight converges toward signal value
- **WHEN** 50 consecutive positive (+1.0) signals are applied to a topic starting at weight 0
- **THEN** the weight SHALL converge above 0.9 and not exceed 1.05
- **THEN** the weight at step 50 SHALL be close to the weight at step 100 (convergence)

#### Scenario: Positive-to-negative shift detected fast
- **WHEN** 10 positive (+1.0) signals build weight to ~0.4
- **WHEN** 8 negative (-1.0) signals follow (opposing the positive weight)
- **THEN** negative signals SHALL use ALPHA_CHANGE (0.13) because they oppose
- **THEN** the weight SHALL cross zero within 8 opposing signals

#### Scenario: Negative-to-positive shift detected fast
- **WHEN** 10 negative (-1.0) signals build weight to ~-0.4
- **WHEN** 5 positive (+1.0) signals follow (opposing the negative weight)
- **THEN** positive signals SHALL use ALPHA_CHANGE (0.13) because they oppose
- **THEN** the weight SHALL cross zero within ~5 opposing signals

#### Scenario: Reinforcement is smooth
- **WHEN** a topic has positive weight 0.5
- **WHEN** a positive (+1.0) signal is applied (reinforcing)
- **THEN** ALPHA_REINFORCE (0.048) SHALL be used
- **THEN** the weight change SHALL be less than 0.1 per step

#### Scenario: Weights are bounded
- **WHEN** 100 consecutive positive (+1.0) signals are applied
- **THEN** the weight SHALL remain between 0.95 and 1.05
- **THEN** the weight SHALL NOT grow unbounded (e.g., to 100.0)
