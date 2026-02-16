## ADDED Requirements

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

### Requirement: Distraction detection on current page
The system SHALL detect when the user is spending time on low-value content sections and surface a subtle warning.

#### Scenario: Distraction warning after prolonged low-value engagement
- **WHEN** the user has spent >2 minutes on sections scored below 30
- **THEN** the system SHALL display a non-intrusive notification: "You've been in a low-value section for X minutes"

#### Scenario: No warning on high-value engagement
- **WHEN** the user is actively engaged with high-scoring content (>70)
- **THEN** no distraction warnings SHALL be shown

### Requirement: Visual dimming of low-value page sections
The content script SHALL visually dim page sections that score below a relevance threshold, making them less visually prominent.

#### Scenario: Low-scoring sections are dimmed
- **WHEN** a page section's relevance score is below 30
- **THEN** the content script SHALL apply a semi-transparent overlay (opacity 0.3) to that section

#### Scenario: Dimming can be toggled off
- **WHEN** the user disables content filtering in settings or via the popup
- **THEN** all dimming overlays SHALL be removed immediately

#### Scenario: User can un-dim a specific section
- **WHEN** the user clicks on a dimmed section
- **THEN** the dimming SHALL be removed for that section
- **THEN** the click SHALL be recorded as positive feedback for that content type

### Requirement: Highlighting of high-value data points
The content script SHALL highlight page elements that score highly for relevance to the user's current research context.

#### Scenario: Key data points are highlighted
- **WHEN** a page element (paragraph, heading, data point) scores above 80 for relevance
- **THEN** the content script SHALL apply a subtle highlight (background color or left-border accent)

#### Scenario: Highlighted elements are linkable
- **WHEN** the user hovers over a highlighted element
- **THEN** a tooltip SHALL appear showing why it was highlighted (e.g., "Matches your research on X")
