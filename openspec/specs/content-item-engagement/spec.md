## ADDED Requirements

### Requirement: Per-visible-content-item viewport tracking
The system SHALL track individual content items (posts, cards, sections) in the viewport using IntersectionObserver. Each item SHALL be identified by a stable ID and tracked independently for engagement signals.

#### Scenario: Content items detected via ExtractionPlan selector
- **WHEN** the tracker initializes on a page with an ExtractionPlan containing a content item selector
- **THEN** the system SHALL use `document.querySelectorAll` with that selector to find trackable items
- **THEN** each found item SHALL be registered with the IntersectionObserver

#### Scenario: Fallback selectors used when no ExtractionPlan
- **WHEN** no ExtractionPlan is available or it lacks a content item selector
- **THEN** the system SHALL fall back to semantic selectors: `article`, `[role="article"]`, `.post`, `.card`
- **THEN** items matching any fallback selector SHALL be tracked

#### Scenario: Each content item receives a stable identifier
- **WHEN** a content item is discovered
- **THEN** the system SHALL generate a stable ID for it (derived from text content hash or DOM position)
- **THEN** the same item SHALL receive the same ID across re-observations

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

#### Scenario: Emotion extraction failure does not block engagement
- **WHEN** `extractEmotions` throws an error (e.g., model not loaded)
- **THEN** the engagement signal SHALL still be emitted
- **THEN** the item's emotions field SHALL be an empty/default EmotionScores object (not undefined)
- **THEN** topic extraction and engagement classification SHALL proceed normally

### Requirement: LLM-based topic extraction with caching
The system SHALL extract semantic topics from each content item's text via an LLM call. Extracted topics SHALL be cached per item to avoid redundant LLM calls.

#### Scenario: Topics extracted on first visibility
- **WHEN** a content item enters the viewport for the first time
- **THEN** the system SHALL extract the item's text content
- **THEN** the system SHALL call the LLM to extract semantic topics from that text
- **THEN** the extracted topics SHALL be cached on the content item record

#### Scenario: Cached topics reused on subsequent visibility
- **WHEN** a content item enters the viewport again after previously having topics extracted
- **THEN** the system SHALL use the cached topics
- **THEN** no additional LLM call SHALL be made for topic extraction

#### Scenario: Topic extraction does not block page rendering
- **WHEN** topic extraction is triggered for a content item
- **THEN** the extraction SHALL run asynchronously
- **THEN** page rendering and scrolling SHALL NOT be blocked

### Requirement: Batched preference updates via chrome.alarms
Engagement events SHALL be buffered and processed in batches rather than immediately. The batch processor SHALL use `chrome.alarms` for MV3 compatibility and persist the event buffer to `chrome.storage.local` to survive service worker termination. The batch processor SHALL write to the VectorStore instead of the topic-preference-store: each topic SHALL be embedded before calling `vectorStore.adjustWeight()` or `vectorStore.insert()`.

#### Scenario: Engagement event buffered
- **WHEN** a positive or negative engagement event is emitted
- **THEN** the event SHALL be added to an in-memory buffer
- **THEN** the event SHALL also be persisted to `chrome.storage.local`

#### Scenario: Batch processing writes to VectorStore
- **WHEN** the batch processing alarm fires (every 5 minutes)
- **THEN** the processor SHALL load all buffered events
- **THEN** for each event, for each topic: the processor SHALL embed the topic string via `embedTexts`
- **THEN** the processor SHALL call `insertVectorEntry(label, weight, embedding)` which delegates to VectorStore's dedup-on-insert (similarity > 0.95 triggers EMA merge, otherwise creates new entry)
- **THEN** the buffer SHALL be cleared after successful processing

#### Scenario: PreferenceBatchDeps interface updated
- **WHEN** the batch processor is constructed
- **THEN** `PreferenceBatchDeps` SHALL include `embedTexts: (texts: string[]) => Promise<number[][]>`
- **THEN** `PreferenceBatchDeps` SHALL include `insertVectorEntry: (label: string, weight: number, embedding: number[]) => Promise<void>` which delegates to VectorStore's `insert()` with built-in dedup + EMA merge
- **THEN** `PreferenceBatchDeps` SHALL NOT include a string-based `adjustWeight(topic, delta)` method

#### Scenario: Buffer survives service worker termination
- **WHEN** the MV3 service worker terminates while events are buffered
- **WHEN** the service worker restarts
- **THEN** the processor SHALL restore the buffer from `chrome.storage.local`
- **THEN** buffered events SHALL be processed on the next alarm

#### Scenario: Partial processing failure preserves remaining events
- **WHEN** batch processing fails partway through
- **THEN** successfully processed events SHALL be cleared from the buffer
- **THEN** unprocessed events SHALL remain in the buffer for the next cycle

#### Scenario: Alarm registered on extension install and startup
- **WHEN** the extension is installed or the browser starts
- **THEN** the system SHALL create a `chrome.alarms` alarm for batch processing with a 5-minute interval
- **THEN** the system SHALL restore any persisted buffer from `chrome.storage.local`
