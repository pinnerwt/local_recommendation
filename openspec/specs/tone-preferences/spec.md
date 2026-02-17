## ADDED Requirements

### Requirement: Tone preference tracker with exponential decay
The system SHALL track the user's emotional tone preferences by recording positive and negative engagement signals alongside their associated emotion scores. Preferences SHALL decay over time using exponential decay with a configurable half-life (default 90 days).

#### Scenario: Positive engagement increases emotion preference scores
- **WHEN** `record({type: 'positive', emotions: {joy: 0.8, curiosity: 0.6}, timestamp})` is called
- **THEN** the tracker SHALL store the entry
- **THEN** `getEmotionScores(now)` SHALL return positive values for joy and curiosity

#### Scenario: Negative engagement decreases emotion preference scores
- **WHEN** `record({type: 'negative', emotions: {anger: 0.7}, timestamp})` is called
- **THEN** the tracker SHALL store the entry
- **THEN** `getEmotionScores(now)` SHALL return a negative value for anger

#### Scenario: Exponential decay reduces old entries' influence
- **WHEN** an entry was recorded at timestamp 0 with `{joy: 1.0}`
- **WHEN** `getEmotionScores(HALF_LIFE_MS)` is called one half-life later
- **THEN** joy's contribution SHALL be approximately 50% of the original weight
- **WHEN** `getEmotionScores(2 * HALF_LIFE_MS)` is called two half-lives later
- **THEN** joy's contribution SHALL be approximately 25% of the original weight

#### Scenario: Default half-life is 90 days
- **WHEN** the tracker is created without explicit half-life configuration
- **THEN** TONE_HALF_LIFE_MS SHALL default to 90 days in milliseconds (7,776,000,000 ms)

#### Scenario: Empty tracker returns all-zero scores
- **WHEN** `getEmotionScores(now)` is called on a tracker with no recorded entries
- **THEN** it SHALL return a record with all emotion keys mapping to 0

#### Scenario: getEntries returns all recorded entries
- **WHEN** multiple entries have been recorded
- **THEN** `getEntries()` SHALL return all entries in recording order

### Requirement: Tone preference persistence via IndexedDB
The tracker SHALL support saving and loading its state to/from IndexedDB via injected dependencies, enabling preference data to survive extension restarts.

#### Scenario: Save persists all entries to IndexedDB
- **WHEN** `save(deps)` is called
- **THEN** all recorded entries SHALL be serialized and stored via the injected persistence deps

#### Scenario: Load restores entries from IndexedDB
- **WHEN** `load(deps)` is called
- **THEN** the tracker SHALL restore all previously saved entries
- **THEN** `getEmotionScores(now)` SHALL return the same scores as before save

#### Scenario: Persistence round-trips correctly
- **WHEN** entries are recorded, saved, then loaded into a new tracker instance
- **THEN** `getEmotionScores(now)` SHALL return equivalent scores

### Requirement: No hardcoded emotion-to-quality mapping
The tone preference system SHALL NOT assign inherent quality value to any emotion. Quality SHALL be learned exclusively from user engagement patterns.

#### Scenario: System does not treat joy as inherently positive
- **WHEN** the user consistently engages negatively with joyful content
- **THEN** the tracker SHALL learn a negative preference for joy
- **THEN** candidates with high joy scores SHALL receive lower tone scores

#### Scenario: System does not treat anger as inherently negative
- **WHEN** the user consistently engages positively with angry content
- **THEN** the tracker SHALL learn a positive preference for anger
- **THEN** candidates with high anger scores SHALL receive higher tone scores
