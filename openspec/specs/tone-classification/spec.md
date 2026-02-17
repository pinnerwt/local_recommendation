## ADDED Requirements

### Requirement: Emotion type system with 28 go_emotions labels
The system SHALL define a canonical set of 28 emotion labels matching the go_emotions taxonomy, along with typed interfaces for emotion scores, tone profiles, and classifier dependencies.

#### Scenario: EMOTION_LABELS contains all 28 go_emotions labels
- **WHEN** the emotion type system is loaded
- **THEN** `EMOTION_LABELS` SHALL be an array of exactly 28 strings: admiration, amusement, anger, annoyance, approval, caring, confusion, curiosity, desire, disappointment, disapproval, disgust, embarrassment, excitement, fear, gratitude, grief, joy, love, nervousness, optimism, pride, realization, relief, remorse, sadness, surprise, neutral

#### Scenario: EmotionScores maps all labels to numeric scores
- **WHEN** emotion classification produces scores
- **THEN** the result SHALL be a `Record<string, number>` with all 28 emotion labels as keys
- **THEN** each value SHALL be a number between 0 and 1 representing raw model probability

#### Scenario: ToneProfile uses numeric scoring fields
- **WHEN** a ToneProfile is constructed
- **THEN** it SHALL contain `formality` as `number` (0–1, where 0 = casual and 1 = formal)
- **THEN** it SHALL contain `verbosity` as `number` (0–1, where 0 = concise and 1 = verbose)
- **THEN** it SHALL contain `sentiment` as `number` (0–1, where 0 = negative and 1 = positive)
- **THEN** it SHALL contain `emotions` (EmotionScores) and `dominantEmotions` (Array of {label, score})
- **THEN** it SHALL NOT contain string union types for formality, verbosity, or sentiment

#### Scenario: DEFAULT_TONE_PROFILE has numeric defaults
- **WHEN** no tone data is available
- **THEN** DEFAULT_TONE_PROFILE SHALL have all 28 emotion scores set to 0 except `neutral` which SHALL be 1
- **THEN** DEFAULT_TONE_PROFILE SHALL have `formality: 0.5`, `verbosity: 0.5`, `sentiment: 0.469`

#### Scenario: DEFAULT_EMOTION_SCORES provides fallback
- **WHEN** classification fails or model is unavailable
- **THEN** DEFAULT_EMOTION_SCORES SHALL have all 28 emotion scores set to 0 except `neutral` which SHALL be 1

### Requirement: Local tone classifier factory with lazy-loading
The system SHALL provide a `createLocalToneClassifier(deps)` factory that returns a classifier with `classify`, `isReady`, and `initialize` methods. The classifier SHALL load the go_emotions model lazily on first use via injected dependencies.

#### Scenario: Classifier initializes lazily on first classify call
- **WHEN** `classify(text)` is called and the model has not been loaded
- **THEN** the classifier SHALL call `deps.loadModel()` to obtain a classification pipeline
- **THEN** the classifier SHALL cache the pipeline for subsequent calls
- **THEN** `isReady()` SHALL return true after successful initialization

#### Scenario: Subsequent classify calls reuse the pipeline
- **WHEN** `classify(text)` is called after the model has been loaded
- **THEN** the classifier SHALL NOT call `deps.loadModel()` again
- **THEN** the cached pipeline SHALL be used directly

#### Scenario: Classify returns all 28 emotion scores
- **WHEN** `classify(text)` is called with non-empty text
- **THEN** it SHALL return an EmotionScores object with all 28 emotion labels as keys
- **THEN** each value SHALL be a number between 0 and 1 (raw model probabilities)

#### Scenario: Classify degrades gracefully when model fails
- **WHEN** `deps.loadModel()` throws an error
- **THEN** `classify(text)` SHALL NOT throw
- **THEN** it SHALL return DEFAULT_EMOTION_SCORES
- **THEN** `isReady()` SHALL return false

#### Scenario: Classifier does not import @xenova/transformers directly
- **WHEN** the classifier module is loaded
- **THEN** it SHALL NOT contain any direct import of `@xenova/transformers`
- **THEN** the model pipeline SHALL be received exclusively via `deps.loadModel()`

### Requirement: Emotion-to-profile mapping utilities
The system SHALL provide pure functions that compose a ToneProfile from EmotionScores and source text using quantitative scorer functions.

#### Scenario: buildToneProfile composes scorers into a complete profile
- **WHEN** `buildToneProfile(emotions, text)` is called
- **THEN** it SHALL return a ToneProfile with:
  - `formality` computed by `computeFormality(text)` (from tone-scoring)
  - `verbosity` computed by `computeVerbosity(text)` (from tone-scoring)
  - `sentiment` computed by `computeValence(emotions)` (from tone-scoring)
  - `emotions` set to the input EmotionScores
  - `dominantEmotions` extracted via `extractDominantEmotions(emotions)`

#### Scenario: deriveFormality, deriveSentiment, deriveVerbosity no longer exist
- **WHEN** the emotion-mapper module is loaded
- **THEN** it SHALL NOT export `deriveFormality`, `deriveSentiment`, or `deriveVerbosity` functions
- **THEN** it SHALL NOT export `POSITIVE_EMOTIONS` or `NEGATIVE_EMOTIONS` arrays

#### Scenario: Dominant emotions extracted as top-K
- **WHEN** `extractDominantEmotions(emotions, topK)` is called
- **THEN** it SHALL return the top K emotion labels sorted by score descending
- **THEN** each entry SHALL contain `{label: string, score: number}`
- **THEN** default topK SHALL be 3

### Requirement: Tone classification web worker for offscreen execution
The system SHALL provide a web worker that loads the `SamLowe/roberta-base-go_emotions` model via `@xenova/transformers` and processes classification requests via a message protocol.

#### Scenario: Worker classifies text and returns emotion scores
- **WHEN** the worker receives a message `{type: 'classify', id, text}`
- **THEN** it SHALL run the text through the classification pipeline with `top_k: null`
- **THEN** it SHALL post a response `{type: 'result', id, emotions}` with all 28 emotion scores

#### Scenario: Worker loads model lazily on first request
- **WHEN** the first classify message arrives
- **THEN** the worker SHALL load the pipeline: `pipeline('text-classification', 'SamLowe/roberta-base-go_emotions', { quantized: true })`
- **THEN** subsequent requests SHALL reuse the loaded pipeline

#### Scenario: Worker returns error on failure
- **WHEN** model loading or classification fails
- **THEN** the worker SHALL post `{type: 'error', id, message}` with a descriptive error string
- **THEN** the worker SHALL NOT crash

#### Scenario: Worker runs in offscreen document only
- **WHEN** the tone classification worker is spawned
- **THEN** it SHALL be created within the offscreen document context
- **THEN** it SHALL NOT be imported or spawned from the service worker

### Requirement: ToneProfile persistence via IndexedDB
The system SHALL provide storage functions to persist and retrieve the current ToneProfile using IndexedDB.

#### Scenario: ToneProfile saved to storage
- **WHEN** `save(profile)` is called with a ToneProfile
- **THEN** the profile SHALL be serialized and stored in IndexedDB under a known key

#### Scenario: ToneProfile loaded from storage
- **WHEN** `load()` is called and a profile was previously saved
- **THEN** it SHALL return the deserialized ToneProfile

#### Scenario: Load returns undefined when empty
- **WHEN** `load()` is called and no profile has been saved
- **THEN** it SHALL return `undefined`

#### Scenario: Round-trip preserves profile exactly
- **WHEN** a ToneProfile is saved and then loaded
- **THEN** the loaded profile SHALL deep-equal the saved profile

### Requirement: wink-pos-tagger as POS tagging dependency
The system SHALL use `wink-pos-tagger` for Part-of-Speech tagging in the content script execution context.

#### Scenario: wink-pos-tagger installed and importable
- **WHEN** the tone scoring module is loaded
- **THEN** `wink-pos-tagger` SHALL be importable via standard ES module import
- **THEN** CJS→ESM interop SHALL work correctly in the Vite/WXT build pipeline

#### Scenario: POS tagger runs in content script context
- **WHEN** text is POS-tagged during formality scoring
- **THEN** tagging SHALL execute synchronously in the content script (no async message passing)
- **THEN** the tagger SHALL return tokens with `.pos` properties matching Penn Treebank format (NN, VB, JJ, RB, IN, DT, PRP, UH)
