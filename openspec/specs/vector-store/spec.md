## ADDED Requirements

### Requirement: Dense vector storage with metadata
The system SHALL maintain a persistent store of vector entries where each entry contains a UUID identifier, a 384-dimensional L2-normalized dense embedding, and metadata including label (human-readable topic), weight (signed preference score in [-1, 1]), domain (source domain), lastSeen (timestamp), and modelId (embedding model version). The store SHALL persist to IndexedDB and survive service worker restarts.

#### Scenario: Insert a new vector entry
- **WHEN** `insert("machine learning", 0.8, embedding384)` is called with no similar existing entry
- **THEN** the system SHALL create a new entry with a UUID, the provided embedding, and metadata `{ label: "machine learning", weight: 0.8, domain: "", lastSeen: now, modelId: "all-MiniLM-L6-v2" }`
- **THEN** the entry SHALL be persisted to the `vectorEntries` IndexedDB object store

#### Scenario: Insert with optional metadata override
- **WHEN** `insert("react hooks", 0.5, embedding384, { domain: "reactjs.org" })` is called
- **THEN** the entry's metadata SHALL include `domain: "reactjs.org"` with other fields at defaults

#### Scenario: Retrieve all entries
- **WHEN** `getAll()` is called on a store with 5 entries
- **THEN** the system SHALL return all 5 entries with their embeddings and metadata

#### Scenario: Remove entry by ID
- **WHEN** `remove(id)` is called with an existing entry's UUID
- **THEN** the entry SHALL be deleted from the store

#### Scenario: Clear all entries
- **WHEN** `clear()` is called
- **THEN** all entries SHALL be removed from the store
- **THEN** `getAll()` SHALL return an empty array

### Requirement: Embedding-based deduplication on insert
The system SHALL deduplicate semantically equivalent entries by comparing their embedding vectors on insert. Entries with cosine similarity greater than DEDUP_THRESHOLD (0.95) SHALL be merged using direction-aware EMA rather than creating a new entry.

#### Scenario: Semantically identical entry merges via reinforcing EMA
- **WHEN** `insert("ML algorithms", 0.6, embedding_B)` is called
- **WHEN** an entry "machine learning" exists with weight 0.8 and embedding similarity to embedding_B > 0.95
- **THEN** the system SHALL merge weights using ALPHA_REINFORCE (0.048): `0.048 * 0.6 + (1 - 0.048) * 0.8 ≈ 0.79`
- **THEN** no new entry SHALL be created
- **THEN** the existing entry's lastSeen SHALL be updated

#### Scenario: Opposing merge uses fast alpha
- **WHEN** an entry exists with weight +0.8
- **WHEN** a semantically equivalent entry is inserted with weight -0.5 (similarity > 0.95)
- **THEN** the system SHALL merge using ALPHA_CHANGE (0.13): `0.13 * (-0.5) + (1 - 0.13) * 0.8 ≈ 0.63`

#### Scenario: Dissimilar entry creates new record
- **WHEN** `insert("cooking", 0.3, embedding_C)` is called
- **WHEN** the closest existing entry has similarity < 0.95
- **THEN** a new entry SHALL be created with its own UUID and embedding

### Requirement: k-NN cosine similarity search
The system SHALL support searching for the top-K entries most similar to a query embedding using cosine similarity. Results SHALL be sorted by similarity descending.

#### Scenario: Search returns top-K sorted by similarity
- **WHEN** `search(queryEmbedding, topK=3)` is called on a store with 10 entries
- **THEN** the system SHALL compute cosine similarity between the query and all stored embeddings
- **THEN** the system SHALL return the 3 entries with highest similarity
- **THEN** results SHALL be sorted by similarity descending

#### Scenario: Search on empty store returns empty array
- **WHEN** `search(queryEmbedding)` is called on an empty store
- **THEN** the system SHALL return an empty array

#### Scenario: Search with fewer entries than topK returns all
- **WHEN** `search(queryEmbedding, topK=5)` is called on a store with 2 entries
- **THEN** the system SHALL return both entries sorted by similarity

### Requirement: Weighted similarity scoring
The system SHALL compute a relevance score for a query embedding by taking the weighted mean of the top-K nearest entries: `Σ(similarity_i × weight_i) / K`. The score SHALL be in the range [-1, 1]. When no entries exist or no entries exceed a minimum similarity threshold, the score SHALL return 0 (cold start neutral).

#### Scenario: Score returns weighted mean of top-K
- **WHEN** `score(queryEmbedding, topK=3)` is called
- **WHEN** the top-3 entries have similarities [0.9, 0.8, 0.7] and weights [0.5, -0.3, 0.8]
- **THEN** the score SHALL be `(0.9×0.5 + 0.8×(-0.3) + 0.7×0.8) / 3 = (0.45 - 0.24 + 0.56) / 3 ≈ 0.257`

#### Scenario: Cold start returns 0
- **WHEN** `score(queryEmbedding)` is called on an empty store
- **THEN** the score SHALL be 0

#### Scenario: No similar entries returns 0
- **WHEN** `score(queryEmbedding)` is called and no stored entries exceed the minimum similarity threshold
- **THEN** the score SHALL be 0

#### Scenario: Score is bounded to [-1, 1]
- **WHEN** `score(queryEmbedding)` is called
- **THEN** the returned value SHALL always be within [-1, 1]

### Requirement: Direction-aware EMA weight adjustment
The system SHALL support adjusting an existing entry's weight by finding the nearest entry to a given embedding and applying direction-aware EMA. ALPHA_CHANGE (0.13) SHALL be used when the delta opposes the current weight direction. ALPHA_REINFORCE (0.048) SHALL be used when the delta reinforces the current weight direction.

#### Scenario: Opposing adjustment uses fast alpha
- **WHEN** `adjustWeight(embedding, -0.5)` is called
- **WHEN** the nearest entry has weight +0.8
- **THEN** the system SHALL apply ALPHA_CHANGE: `0.13 * (-0.5) + 0.87 * 0.8 = 0.631`

#### Scenario: Reinforcing adjustment uses slow alpha
- **WHEN** `adjustWeight(embedding, +0.3)` is called
- **WHEN** the nearest entry has weight +0.5
- **THEN** the system SHALL apply ALPHA_REINFORCE: `0.048 * 0.3 + 0.952 * 0.5 = 0.4904`

#### Scenario: No matching entry triggers insert
- **WHEN** `adjustWeight(embedding, +0.5)` is called
- **WHEN** no existing entry is sufficiently similar to the embedding
- **THEN** the system SHALL NOT throw an error
- **THEN** the caller SHALL handle the no-match case (typically by inserting a new entry)

### Requirement: Model change invalidation
The system SHALL store the embedding model identifier alongside each vector entry. When the model changes, entries with stale model identifiers SHALL be removed to prevent comparing embeddings from different vector spaces.

#### Scenario: Model identifier matches — no action
- **WHEN** `invalidateOnModelChange("all-MiniLM-L6-v2")` is called
- **WHEN** all entries have modelId "all-MiniLM-L6-v2"
- **THEN** no entries SHALL be removed

#### Scenario: Model identifier differs — stale entries removed
- **WHEN** `invalidateOnModelChange("new-model-v3")` is called
- **WHEN** entries have modelId "all-MiniLM-L6-v2"
- **THEN** all entries with mismatched modelId SHALL be removed from the store

### Requirement: IndexedDB persistence across service worker restarts
The VectorStore SHALL load all entries from IndexedDB on initialization and persist changes on every insert, update, or remove operation. A new VectorStore instance created after a service worker restart SHALL have access to all previously stored entries.

#### Scenario: Data persists across instances
- **WHEN** a VectorStore instance inserts 3 entries and is destroyed
- **WHEN** a new VectorStore instance is created
- **THEN** `getAll()` SHALL return all 3 entries with correct data

#### Scenario: Changes are immediately persisted
- **WHEN** `insert()` is called
- **THEN** the entry SHALL be written to IndexedDB before the promise resolves
- **THEN** a concurrent read from IndexedDB SHALL see the new entry

### Requirement: Configurable TOP_K parameter
The default TOP_K for `search()` and `score()` SHALL be 3. Callers MAY override TOP_K per call.

#### Scenario: Default TOP_K is 3
- **WHEN** `score(queryEmbedding)` is called without specifying topK
- **THEN** the system SHALL use topK=3

#### Scenario: Custom TOP_K is respected
- **WHEN** `score(queryEmbedding, topK=5)` is called
- **THEN** the system SHALL use the top 5 entries for scoring
