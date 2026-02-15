## MODIFIED Requirements

### Requirement: Browsing signal collection on whitelisted domains
The content script SHALL collect browsing signals on whitelisted domains. Signals include: dwell time, scroll depth percentage, click depth (number of clicks on the page), return visits (same domain within 24h), and quick bounces (leaving within 5 seconds).

#### Scenario: Dwell time is measured from page load to navigation
- **WHEN** the user is on a whitelisted domain
- **THEN** the system SHALL record the time elapsed from page load (or tab focus) to navigation away (or tab blur)
- **THEN** the signal SHALL be reported to the background service worker

#### Scenario: Scroll depth is tracked as a percentage
- **WHEN** the user scrolls on a whitelisted page
- **THEN** the system SHALL record the maximum scroll depth as a percentage of total page height
- **THEN** the signal SHALL use `IntersectionObserver` to avoid scroll event listener overhead

#### Scenario: Quick bounce is detected within 5 seconds
- **WHEN** the user navigates away from a page within 5 seconds of loading
- **THEN** the system SHALL report a quick-bounce signal for that URL

#### Scenario: Return visit is detected within 24 hours
- **WHEN** the user visits a domain they have visited within the past 24 hours
- **THEN** the system SHALL report a return-visit signal with the count of visits in the window

#### Scenario: Signals are only collected on whitelisted domains
- **WHEN** the user is on a non-whitelisted domain
- **THEN** no signals SHALL be collected or reported

#### Scenario: Signals are persisted to IndexedDB
- **WHEN** the background service worker receives a signal via `reportSignal`
- **THEN** the signal SHALL be written to the `signals` IndexedDB object store
- **THEN** the signal SHALL NOT be stored in chrome.storage.local

#### Scenario: Return visit detection queries IndexedDB by domain and time range
- **WHEN** the system checks for return visits
- **THEN** it SHALL query the `signals` store using the `by-domain-timestamp` index for the current domain within the past 24 hours
- **THEN** it SHALL NOT load all signals into memory

### Requirement: User embedding construction via LLM topic extraction
The system SHALL maintain a user embedding — a topic vector representing the user's interests — constructed by periodically feeding browsing signals and visited page summaries to the LLM for topic extraction.

#### Scenario: Embedding is built from browsing history
- **WHEN** the embedding refresh job runs
- **THEN** the system SHALL query the `signals` IndexedDB store for signals from the past 7 days using the `by-timestamp` index
- **THEN** the LLM SHALL extract topic labels with weights from the collected data
- **THEN** the resulting topic vector SHALL be stored in the `embeddings` IndexedDB object store with a new version record

#### Scenario: Embedding refresh runs every 2-4 hours
- **WHEN** a `chrome.alarms` event fires for embedding refresh
- **THEN** the system SHALL trigger an incremental embedding update job in the offscreen document

#### Scenario: Embedding incorporates incremental updates
- **WHEN** significant new signals arrive between scheduled refreshes
- **THEN** the system SHALL merge new topic weights with the existing embedding using exponential moving average

#### Scenario: Embedding version history is maintained
- **WHEN** a new embedding is saved
- **THEN** the previous embedding versions SHALL be preserved in the `embeddings` store
- **THEN** each version SHALL record `createdAt` and `signalCount`
- **THEN** the data-lifecycle module SHALL limit retained versions to the most recent 5

### Requirement: Temporal pattern detection
The system SHALL detect correlations between time-of-day, day-of-week, and the user's browsing activity to identify recurring patterns.

#### Scenario: System identifies morning research pattern
- **WHEN** the user consistently visits technical documentation between 9-11 AM on weekdays
- **THEN** the system SHALL record a temporal pattern entry: `{timeSlot: "09:00-11:00", days: ["mon","tue","wed","thu","fri"], topics: ["technical-docs"], confidence: 0.8}`

#### Scenario: Temporal patterns have minimum confidence threshold
- **WHEN** a potential pattern has fewer than 5 occurrences
- **THEN** the system SHALL NOT surface it as a confirmed pattern

#### Scenario: Detected patterns are persisted to IndexedDB
- **WHEN** the temporal pattern detector produces patterns
- **THEN** the patterns SHALL be written to the `temporalPatterns` IndexedDB object store
- **THEN** each pattern record SHALL include a `detectedAt` timestamp for lifecycle management

#### Scenario: Pattern detection queries signals from IndexedDB
- **WHEN** the pattern detector runs
- **THEN** it SHALL query the `signals` store using the `by-timestamp` index for the configured decay window
- **THEN** it SHALL NOT load all signals into memory

### Requirement: Feedback tracking with temporal decay
The system SHALL track explicit and implicit user feedback on recommendations and content. Feedback signals SHALL decay over time using a 30-day half-life.

#### Scenario: Positive feedback boosts topic weight
- **WHEN** the user clicks on a recommended page and dwells for >30 seconds
- **THEN** the system SHALL record a positive feedback signal for that page's topics

#### Scenario: Negative feedback reduces topic weight
- **WHEN** the user dismisses a recommendation or bounces in <5 seconds
- **THEN** the system SHALL record a negative feedback signal

#### Scenario: Old feedback decays over 30-day half-life
- **WHEN** feedback is 30 days old
- **THEN** its weight in scoring calculations SHALL be reduced by 50%
- **WHEN** feedback is 60 days old
- **THEN** its weight SHALL be reduced by 75%

#### Scenario: Feedback entries are persisted to IndexedDB
- **WHEN** a feedback signal is recorded
- **THEN** the entry SHALL be written to the `feedback` IndexedDB object store with `type`, `topics`, `url`, `timestamp`
- **THEN** the entry SHALL NOT be stored in chrome.storage.local

#### Scenario: Decay calculation queries feedback by time range
- **WHEN** the scoring pipeline calculates topic feedback scores
- **THEN** it SHALL query the `feedback` store using the `by-timestamp` index
- **THEN** it SHALL apply the decay formula per-entry based on the entry's age
