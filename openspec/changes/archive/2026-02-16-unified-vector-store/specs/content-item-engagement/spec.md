## MODIFIED Requirements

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
