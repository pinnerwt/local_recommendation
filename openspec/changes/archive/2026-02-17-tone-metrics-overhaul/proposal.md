## Why

Formality, sentiment, and verbosity in ToneProfile are derived from crude 3-bucket heuristics — formality from neutral emotion dominance (conceptually wrong), sentiment from equal-weight positive/negative sums, verbosity from average sentence length. These produce low-resolution categorical labels that lose information before reaching the LLM prompt. Meanwhile, the intent-labeling feature makes an LLM call (`generateReasons`) to produce tooltip text that most users never read, wasting API credits on every scored page.

## What Changes

- **BREAKING** — `ToneProfile.formality`, `.sentiment`, `.verbosity` change from string unions (`'formal' | 'casual' | 'mixed'`, etc.) to continuous `number` (0–1)
- **BREAKING** — `DEFAULT_TONE_PROFILE` defaults change from string values to numeric (0.5 / 0.5 / 0.469)
- New formality scorer using Heylighen F-score (POS-tag-based) + lexical features with length-adaptive blending via `wink-pos-tagger`
- New sentiment scorer using NRC VAD Lexicon valence scores weighted by Plutchik emotion intensity hierarchy
- New verbosity scorer using Coleman-Liau Index + Type-Token Ratio composite
- New prompt directive mappers that convert continuous 0–1 scores to categorical labels + descriptors for the LLM (research shows LLMs respond better to categorical directives than raw numbers)
- Reply generation prompt (Prompt 5) updated to use categorical directives instead of raw interpolated values
- **BREAKING** — `generateReasons` LLM call removed from intent-labeling; `ScoringDeps` interface loses `generateReasons`; badge tooltip changes from `"High relevance - {reason}"` to `"High relevance (64%)"`
- New dependency: `wink-pos-tagger` (160KB, Penn Treebank POS tagset, CJS module)

## Capabilities

### New Capabilities
- `tone-scoring`: Quantitative local scoring functions — formality (F-score + lexical blending), sentiment (VAD valence-weighted), verbosity (Coleman-Liau + TTR) — all returning continuous 0–1 scores, plus prompt directive mappers that convert scores to categorical LLM directives

### Modified Capabilities
- `tone-classification`: ToneProfile fields change from string unions to numeric 0–1; DEFAULT_TONE_PROFILE uses numeric defaults; `deriveFormality`/`deriveSentiment`/`deriveVerbosity` replaced by new scorer functions; `buildToneProfile` rewired to use new scorers; new `wink-pos-tagger` dependency added
- `auto-interactions`: Reply generation prompt switches from raw value interpolation (`formality=${value}`) to categorical+descriptor directives (`Tone: Formal. Use complete sentences...`); tone profiler merge logic updated for numeric field averaging
- `intent-labeling`: `generateReasons` LLM call removed entirely; `ScoringDeps` interface simplified (no `generateReasons`); badge tooltip format changed from dynamic reason text to static percentage display

## Impact

- **Types** — `ToneProfile` interface is a breaking change; all consumers of `.formality`, `.sentiment`, `.verbosity` must handle `number` instead of string unions
- **Dependencies** — `wink-pos-tagger` added (160KB CJS package, needs Vite CJS→ESM interop verification)
- **API costs** — One fewer LLM call per intent-labeling page load (the `generateReasons` call is removed)
- **Files touched** — `src/infra/tone/` (types, emotion-mapper, new scorer files), `src/features/auto-interactions/` (index, tone-profiler), `src/features/intent-labeling/` (scoring, badge-logic, index)
- **No impact on** — go_emotions model, tone-worker.ts, tone-classifier.ts, recommendation engine's `toneScore` (uses EmotionScores directly)
