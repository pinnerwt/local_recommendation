## ADDED Requirements

### Requirement: Formality scorer with Heylighen F-score and lexical feature blending
The system SHALL provide a `computeFormality(text: string): number` function that returns a continuous 0–1 formality score, where 0 = maximally casual and 1 = maximally formal. The scorer SHALL blend a POS-tag-based Heylighen F-score with lexical feature analysis using a length-adaptive weight.

#### Scenario: Heylighen F-score computed from POS tag distribution
- **WHEN** `computeHeylighenFScore(text)` is called with non-empty text
- **THEN** the system SHALL POS-tag the text using `wink-pos-tagger` with Penn Treebank tags
- **THEN** it SHALL count tokens in 8 categories: nouns (NN\*), adjectives (JJ\*), prepositions (IN), articles (DT), pronouns (PRP\*), verbs (VB\*), adverbs (RB\*), interjections (UH)
- **THEN** it SHALL compute `F = (noun + adj + prep + article − pronoun − verb − adverb − interjection + N) / (2 × N)` where N = total token count
- **THEN** the result SHALL be a number in [0, 1]

#### Scenario: Lexical formality computed from surface features
- **WHEN** `computeLexicalFormality(text)` is called
- **THEN** the system SHALL measure contraction density (n't, 're, 'll, 've, 'm, 'd, 's per word)
- **THEN** the system SHALL measure first/second person pronoun density (I, me, my, mine, myself, you, your, yours, yourself, we, us, our, ours, ourselves per word)
- **THEN** the system SHALL count slang markers from a hardcoded set (gonna, wanna, dunno, ain't, gotta, kinda, sorta, lol, omg, btw, tbh, imo, ngl, fr, bruh, nah, yep, yeah, nope, hey, yo, idk, smh)
- **THEN** the system SHALL measure exclamation mark density
- **THEN** the result SHALL be `1.0 − (contractionPenalty + pronounPenalty + slangPenalty + exclamationPenalty)` clamped to [0, 1]

#### Scenario: Length-adaptive blending weights lexical features for short text
- **WHEN** `computeFormality(text)` is called
- **THEN** the system SHALL compute `α = min(wordCount / 200, 0.7)`
- **THEN** it SHALL return `α × fScore + (1 − α) × lexicalFormality`
- **THEN** for a 20-word text, α SHALL be approximately 0.1 (lexical dominates ~90%)
- **THEN** for a 200+ word text, α SHALL be 0.7 (F-score dominates 70%)

#### Scenario: Formal academic text scores high
- **WHEN** `computeFormality` is called with text like "The empirical analysis demonstrates substantial correlation between the proposed methodology and observed outcomes."
- **THEN** the result SHALL be greater than 0.6

#### Scenario: Casual social media text scores low
- **WHEN** `computeFormality` is called with text like "lol yeah I don't think that's gonna work tbh"
- **THEN** the result SHALL be less than 0.3

#### Scenario: Empty or minimal text returns neutral
- **WHEN** `computeFormality` is called with an empty string
- **THEN** the result SHALL be 0.5

### Requirement: VAD valence constants for emotion-to-sentiment mapping
The system SHALL provide hardcoded lookup tables mapping all 28 go_emotions labels to NRC VAD Lexicon valence scores and Plutchik intensity weights.

#### Scenario: EMOTION_VALENCE maps all 28 labels to valence scores
- **WHEN** `EMOTION_VALENCE` is accessed
- **THEN** it SHALL be a `Record<string, number>` with exactly 28 entries (one per EMOTION_LABELS entry)
- **THEN** all values SHALL be in [0, 1] where 0 = most negative and 1 = most positive
- **THEN** `joy` SHALL have the highest valence (0.980)
- **THEN** `sadness` SHALL have the lowest valence (0.052)
- **THEN** `neutral` SHALL have mid-range valence (0.469)

#### Scenario: EMOTION_INTENSITY maps all 28 labels to Plutchik weights
- **WHEN** `EMOTION_INTENSITY` is accessed
- **THEN** it SHALL be a `Record<string, number>` with exactly 28 entries
- **THEN** all values SHALL be in (0, 1] (strictly positive)
- **THEN** primary emotions (love, anger, grief) SHALL have intensity ≥ 0.9
- **THEN** tertiary emotions (confusion, realization) SHALL have intensity ≤ 0.4
- **THEN** `neutral` SHALL have the lowest intensity (0.1)

### Requirement: Sentiment scorer with VAD valence-weighted computation
The system SHALL provide a `computeValence(emotions: EmotionScores): number` function that returns a continuous 0–1 sentiment score weighted by both NRC VAD valence and Plutchik emotion intensity.

#### Scenario: Valence computed as intensity-weighted average
- **WHEN** `computeValence(emotions)` is called with emotion scores
- **THEN** for each emotion with score > 0, the system SHALL compute `emotionScore × EMOTION_VALENCE[label] × EMOTION_INTENSITY[label]` as numerator contribution
- **THEN** the denominator SHALL be `Σ(emotionScore × EMOTION_INTENSITY[label])`
- **THEN** the result SHALL be `numerator / denominator`

#### Scenario: Strong positive emotions produce high valence
- **WHEN** `computeValence` is called with `{joy: 0.9, love: 0.8, gratitude: 0.7}`
- **THEN** the result SHALL be greater than 0.85

#### Scenario: Strong negative emotions produce low valence
- **WHEN** `computeValence` is called with `{anger: 0.9, disgust: 0.7}`
- **THEN** the result SHALL be less than 0.2

#### Scenario: Intensity weighting differentiates same-score emotions
- **WHEN** `computeValence({love: 0.5})` is compared to `computeValence({approval: 0.5})`
- **THEN** the love-only valence SHALL be higher than approval-only valence because love has higher Plutchik intensity (1.0 vs 0.5)

#### Scenario: All-zero emotions return neutral valence
- **WHEN** `computeValence` is called with all emotion scores at 0
- **THEN** the result SHALL be 0.469 (neutral VAD valence)

#### Scenario: DEFAULT_EMOTION_SCORES produce neutral valence
- **WHEN** `computeValence(DEFAULT_EMOTION_SCORES)` is called
- **THEN** the result SHALL be approximately 0.469

### Requirement: Verbosity scorer with Coleman-Liau Index and Type-Token Ratio
The system SHALL provide a `computeVerbosity(text: string): number` function that returns a continuous 0–1 verbosity score using a composite of Coleman-Liau Index (70% weight) and inverted Type-Token Ratio (30% weight).

#### Scenario: Coleman-Liau Index computed from character counts
- **WHEN** `computeColemanLiau(text)` is called
- **THEN** it SHALL compute `L = (letterCount / wordCount) × 100` and `S = (sentenceCount / wordCount) × 100`
- **THEN** it SHALL compute `CLI = 0.0588 × L − 0.296 × S − 15.8`
- **THEN** it SHALL normalize to [0, 1] via `clamp(CLI / 16, 0, 1)`
- **THEN** letter count SHALL count only `[a-zA-Z]` characters
- **THEN** sentence count SHALL split on `[.!?]+` with minimum 1

#### Scenario: Type-Token Ratio measures vocabulary diversity
- **WHEN** `computeTypeTokenRatio(text)` is called
- **THEN** it SHALL compute `uniqueWords.size / wordCount`
- **THEN** the result SHALL be in [0, 1]

#### Scenario: Composite verbosity score weighted correctly
- **WHEN** `computeVerbosity(text)` is called
- **THEN** the result SHALL be `0.7 × normalizedCLI + 0.3 × (1 − TTR)`
- **THEN** the result SHALL be in [0, 1]

#### Scenario: Simple concise text scores low
- **WHEN** `computeVerbosity("Hi.")` is called
- **THEN** the result SHALL be less than 0.2

#### Scenario: Complex verbose text scores high
- **WHEN** `computeVerbosity` is called with complex multi-clause academic text
- **THEN** the result SHALL be greater than 0.5

#### Scenario: Empty text returns zero
- **WHEN** `computeVerbosity("")` is called
- **THEN** the result SHALL be 0.0

### Requirement: Prompt directive mappers for categorical LLM tone control
The system SHALL provide three mapper functions that convert continuous 0–1 tone scores to categorical labels with descriptive guidance strings for LLM prompts.

#### Scenario: Formality directive maps to three tiers
- **WHEN** `formalityDirective(score)` is called with score > 0.7
- **THEN** it SHALL return a string containing "Formal" and guidance about complete sentences, avoiding contractions, professional vocabulary
- **WHEN** score is > 0.4 and ≤ 0.7
- **THEN** it SHALL return a string containing "Balanced" and guidance about professional clarity with approachable, natural phrasing
- **WHEN** score is ≤ 0.4
- **THEN** it SHALL return a string containing "Casual" and guidance about conversational style, contractions encouraged

#### Scenario: Sentiment directive maps to three tiers
- **WHEN** `sentimentDirective(score)` is called with score > 0.65
- **THEN** it SHALL return a string containing "Warm" and guidance about positivity, encouragement, and genuine supportiveness
- **WHEN** score is > 0.35 and ≤ 0.65
- **THEN** it SHALL return a string containing "Neutral" and guidance about objective, even-handed, and matter-of-fact perspective
- **WHEN** score is ≤ 0.35
- **THEN** it SHALL return a string containing "Critical" and guidance about direct, analytical, and constructively critical voice

#### Scenario: Verbosity directive maps to three tiers
- **WHEN** `verbosityDirective(score)` is called with score > 0.6
- **THEN** it SHALL return a string containing "Detailed" and guidance about elaborate explanations
- **WHEN** score is > 0.3 and ≤ 0.6
- **THEN** it SHALL return a string containing "Moderate" and guidance about clear and complete
- **WHEN** score is ≤ 0.3
- **THEN** it SHALL return a string containing "Concise" and guidance about brief, to the point

#### Scenario: Directives contain actionable guidance not just labels
- **WHEN** any directive function is called
- **THEN** the returned string SHALL be longer than 30 characters
- **THEN** the string SHALL contain both a categorical label and descriptive guidance
- **THEN** the string SHALL NOT contain raw numeric scores
