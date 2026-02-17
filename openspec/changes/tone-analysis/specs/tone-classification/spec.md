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

#### Scenario: ToneProfile uses emotion-based structure
- **WHEN** a ToneProfile is constructed
- **THEN** it SHALL contain `formality` (formal/casual/mixed), `verbosity` (concise/detailed/mixed), `sentiment` (positive/critical/neutral), `emotions` (EmotionScores), and `dominantEmotions` (Array of {label, score})
- **THEN** it SHALL NOT contain a `commonPhrases` field

#### Scenario: DEFAULT_TONE_PROFILE has correct shape
- **WHEN** no tone data is available
- **THEN** DEFAULT_TONE_PROFILE SHALL have all 28 emotion scores set to 0 except `neutral` which SHALL be 1
- **THEN** DEFAULT_TONE_PROFILE SHALL have `formality: 'mixed'`, `verbosity: 'mixed'`, `sentiment: 'neutral'`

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
The system SHALL provide pure functions that derive formality, verbosity, sentiment, and dominant emotions from raw EmotionScores.

#### Scenario: Formality derived from neutral dominance
- **WHEN** `deriveFormality(emotions)` is called and `neutral` score exceeds 0.5
- **THEN** it SHALL return `'formal'`
- **WHEN** strong non-neutral emotions are present (sum of top-3 non-neutral > 1.0)
- **THEN** it SHALL return `'casual'`
- **WHEN** neither condition is met
- **THEN** it SHALL return `'mixed'`

#### Scenario: Sentiment derived from emotion group dominance
- **WHEN** `deriveSentiment(emotions)` is called
- **THEN** it SHALL sum scores for positive emotions (admiration, amusement, approval, caring, desire, excitement, gratitude, joy, love, optimism, pride, relief)
- **THEN** it SHALL sum scores for negative emotions (anger, annoyance, disappointment, disapproval, disgust, embarrassment, fear, grief, nervousness, remorse, sadness)
- **THEN** if positive sum exceeds negative sum by a threshold, it SHALL return `'positive'`
- **THEN** if negative sum exceeds positive sum by a threshold, it SHALL return `'critical'`
- **THEN** otherwise it SHALL return `'neutral'`

#### Scenario: Verbosity derived from text metrics
- **WHEN** `deriveVerbosity(text)` is called
- **THEN** it SHALL compute average sentence length in words
- **THEN** if average < 15 words, it SHALL return `'concise'`
- **THEN** if average > 25 words, it SHALL return `'detailed'`
- **THEN** otherwise it SHALL return `'mixed'`

#### Scenario: Dominant emotions extracted as top-K
- **WHEN** `extractDominantEmotions(emotions, topK)` is called
- **THEN** it SHALL return the top K emotion labels sorted by score descending
- **THEN** each entry SHALL contain `{label: string, score: number}`
- **THEN** default topK SHALL be 3

#### Scenario: buildToneProfile composes all derivations
- **WHEN** `buildToneProfile(emotions, text)` is called
- **THEN** it SHALL return a ToneProfile with formality, verbosity, sentiment derived from the inputs, plus raw emotions and dominant emotions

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
