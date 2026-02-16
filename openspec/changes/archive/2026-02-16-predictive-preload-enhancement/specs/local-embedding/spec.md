## ADDED Requirements

### Requirement: Local sentence embedding via Transformers.js
The system SHALL provide a local sentence embedding capability using the `all-MiniLM-L6-v2` model via Transformers.js, running entirely in a Web Worker to avoid blocking the main thread. The embedder SHALL produce 384-dimensional L2-normalized vectors suitable for cosine similarity comparison.

#### Scenario: Single text embedding
- **WHEN** a caller invokes `embed(['hello world'])`
- **THEN** the system SHALL return an array containing one 384-dimensional vector
- **THEN** the vector SHALL be L2-normalized (magnitude approximately 1.0)

#### Scenario: Batch text embedding
- **WHEN** a caller invokes `embed(['text one', 'text two', 'text three'])`
- **THEN** the system SHALL return an array of 3 vectors, each 384-dimensional
- **THEN** each vector SHALL be L2-normalized

#### Scenario: Semantically similar texts produce similar vectors
- **WHEN** two semantically similar texts are embedded (e.g., "artificial intelligence" and "AI model")
- **THEN** their cosine similarity SHALL be significantly higher than the similarity between unrelated texts (e.g., "artificial intelligence" and "cooking recipe")

### Requirement: Lazy model initialization
The embedding model SHALL NOT load at import time. The model SHALL load lazily on the first `initialize()` call and cache the pipeline instance for subsequent use.

#### Scenario: Model is not loaded at import
- **WHEN** the embedder module is imported
- **THEN** `isReady()` SHALL return `false`
- **THEN** no model download or initialization SHALL occur

#### Scenario: Model loads on first initialize call
- **WHEN** `initialize()` is called for the first time
- **THEN** the model SHALL load and become ready for embedding
- **THEN** `isReady()` SHALL return `true`
- **THEN** subsequent `initialize()` calls SHALL be no-ops

#### Scenario: Embed call before initialization
- **WHEN** `embed()` is called before `initialize()`
- **THEN** the system SHALL automatically initialize before embedding
- **THEN** the embedding result SHALL be returned normally

### Requirement: Web Worker isolation
The embedding model SHALL run in a dedicated Web Worker to prevent blocking the main thread or the MV3 service worker during model loading and inference.

#### Scenario: Model loading does not block main thread
- **WHEN** the model is loading (downloading WASM, weights)
- **THEN** the main thread SHALL remain responsive
- **THEN** other message handlers SHALL continue processing

#### Scenario: Embedding computation does not block main thread
- **WHEN** an embedding computation is in progress
- **THEN** the main thread SHALL remain responsive

### Requirement: Dependency-injectable embedder
The embedder SHALL accept its model-loading function via dependency injection to support test mocking without requiring the actual Transformers.js library.

#### Scenario: Embedder constructed with mock model loader
- **WHEN** an embedder is created with a mock `loadModel` function
- **THEN** `initialize()` SHALL call the mock instead of loading the real model
- **THEN** unit tests SHALL run without downloading the actual model
