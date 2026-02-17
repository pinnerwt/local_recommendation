## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: Formality derived from neutral dominance
**Reason**: Conceptually incorrect — neutral emotion score does not correlate with linguistic formality. Replaced by Heylighen F-score + lexical feature blending in the tone-scoring capability.
**Migration**: Use `computeFormality(text)` from `tone-scoring` instead of `deriveFormality(emotions)`.

### Requirement: Sentiment derived from emotion group dominance
**Reason**: Equal-weight positive/negative summing loses intensity information. Replaced by VAD valence-weighted computation in tone-scoring capability.
**Migration**: Use `computeValence(emotions)` from `tone-scoring` instead of `deriveSentiment(emotions)`.

### Requirement: Verbosity derived from text metrics
**Reason**: Average words-per-sentence is a single crude signal. Replaced by Coleman-Liau + TTR composite in tone-scoring capability.
**Migration**: Use `computeVerbosity(text)` from `tone-scoring` instead of `deriveVerbosity(text)`.
