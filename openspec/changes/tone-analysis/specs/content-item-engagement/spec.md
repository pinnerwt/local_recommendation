## ADDED Requirements

### Requirement: Emotion extraction dependency on ContentItemTracker
The `ContentItemTrackerDeps` interface SHALL include an `extractEmotions` function that runs alongside the existing `extractTopics` to classify the emotional tone of content items.

#### Scenario: extractEmotions is a separate dependency from extractTopics
- **WHEN** `ContentItemTrackerDeps` is defined
- **THEN** it SHALL include `extractEmotions: (text: string) => Promise<EmotionScores>`
- **THEN** `extractEmotions` SHALL be a separate function from `extractTopics`
- **THEN** the two functions SHALL NOT be merged into a single extraction call

#### Scenario: Emotions extracted in parallel with topics
- **WHEN** a content item enters the viewport for the first time
- **THEN** the system SHALL call `extractTopics` and `extractEmotions` in parallel (Promise.all)
- **THEN** both results SHALL be cached on the content item record

#### Scenario: Cached emotions reused on subsequent visibility
- **WHEN** a content item enters the viewport again after previously having emotions extracted
- **THEN** the system SHALL use the cached emotions
- **THEN** no additional `extractEmotions` call SHALL be made

## MODIFIED Requirements

### Requirement: Dwell-time engagement classification
The system SHALL classify engagement as positive or negative based on how long a content item remains visible in the viewport. Engagement callbacks SHALL include the content item's emotion data when available.

#### Scenario: Item visible longer than 3 seconds triggers positive engagement
- **WHEN** a content item enters the viewport
- **WHEN** the item remains visible for more than 3 seconds
- **THEN** the system SHALL emit a positive engagement signal for that item
- **THEN** the signal SHALL include the item's cached topics and URL (if available)
- **THEN** the signal SHALL include the item's cached emotions (EmotionScores)

#### Scenario: Item visible less than 1 second triggers negative engagement
- **WHEN** a content item enters the viewport
- **WHEN** the item leaves the viewport in less than 1 second (scroll-past)
- **THEN** the system SHALL emit a negative engagement signal for that item
- **THEN** the signal SHALL include the item's cached topics and URL (if available)
- **THEN** the signal SHALL include the item's cached emotions (EmotionScores)

#### Scenario: Item visible between 1 and 3 seconds triggers no signal
- **WHEN** a content item enters the viewport
- **WHEN** the item leaves the viewport between 1 and 3 seconds
- **THEN** the system SHALL NOT emit any engagement signal (ambiguous intent)

#### Scenario: Click on content item triggers positive engagement
- **WHEN** a user clicks on a tracked content item
- **THEN** the system SHALL emit a positive engagement signal immediately
- **THEN** the signal SHALL include the item's cached topics and URL (if available)
- **THEN** the signal SHALL include the item's cached emotions (EmotionScores)

#### Scenario: Emotion extraction failure does not block engagement
- **WHEN** `extractEmotions` throws an error (e.g., model not loaded)
- **THEN** the engagement signal SHALL still be emitted
- **THEN** the item's emotions field SHALL be an empty/default EmotionScores object (not undefined)
- **THEN** topic extraction and engagement classification SHALL proceed normally
