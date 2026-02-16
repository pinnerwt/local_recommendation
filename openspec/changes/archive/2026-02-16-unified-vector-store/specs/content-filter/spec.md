## MODIFIED Requirements

### Requirement: Real-time Attention Score tracking
The system SHALL compute a real-time "Attention Score" (0-100) for the current page based on content relevance to the user's stored preferences via the VectorStore. The initial score SHALL be derived by embedding page topics, querying `vectorStore.score(topicEmbedding)` to get a [-1, 1] score, then mapping to [0, 100] via `(score + 1) / 2 × 100`. The score SHALL update as the user interacts with the page.

#### Scenario: Attention Score is computed on page load
- **WHEN** a whitelisted page loads
- **THEN** the system SHALL extract page topics and embed them
- **THEN** the system SHALL call `vectorStore.score(topicEmbedding)` to get a relevance score in [-1, 1]
- **THEN** the score SHALL be mapped to [0, 100] via `Math.round((score + 1) / 2 * 100)`
- **THEN** the score SHALL be clamped to [0, 100]
- **THEN** the score SHALL be displayed in the extension popup or as a subtle badge

#### Scenario: Cold start maps to neutral 50
- **WHEN** the VectorStore is empty (no preferences stored)
- **THEN** `vectorStore.score()` SHALL return 0
- **THEN** the initial Attention Score SHALL be 50 (neutral)

#### Scenario: Score updates based on user engagement
- **WHEN** the user has been on the page for >30 seconds with minimal scroll or interaction
- **THEN** the Attention Score SHALL decrease to reflect potential distraction

#### Scenario: AttentionScoreDeps no longer requires getUserEmbedding
- **WHEN** the AttentionScoreTracker is constructed
- **THEN** `AttentionScoreDeps` SHALL require `scoreTopics: (topics: string[]) => Promise<number>` which delegates to VectorStore scoring via the RPC layer
- **THEN** `AttentionScoreDeps` SHALL NOT include `getUserEmbedding`
- **THEN** no sparse TopicVector or sparse `cosineSimilarity` SHALL be used
