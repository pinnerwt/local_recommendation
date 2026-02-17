## Why

The auto-interactions feature currently relies on LLM calls for tone analysis — every tone profile refresh sends text to the LLM provider for formality/verbosity/sentiment extraction. This is slow (~1-3s per call), costs API tokens, and blocks reply generation on network availability. A local go_emotions model (`SamLowe/roberta-base-go_emotions`, quantized INT8, ~125MB) running via the already-present `@xenova/transformers` dependency can classify 28 emotion labels in ~80-150ms with zero API cost. Additionally, tone is currently not factored into the recommendation engine — content scoring ignores the emotional tone users prefer, missing a meaningful personalization signal.

## What Changes

- **Replace LLM-based tone analysis with local classification**: The `ToneProfiler` in auto-interactions drops the `llmAnalyzeTone` dependency and uses a local go_emotions classifier running in a dedicated web worker within the offscreen document. Tone detection becomes fully offline. **BREAKING**: `ToneProfile` drops `commonPhrases` field, adds `emotions: Record<string, number>` and `dominantEmotions: Array<{label, score}>`.
- **Add learnable tone preference tracking**: A new `TonePreferenceTracker` records which emotional tones the user engages with (positive or negative engagement signals). Preferences decay with a 90-day half-life via exponential decay, stored in IndexedDB.
- **Integrate tone into recommendation scoring**: The scorer formula changes from `0.50r + 0.25rec + 0.25eng` to `0.40r + 0.20rec + 0.20eng + 0.20tone`. **BREAKING**: `SCORER_VERSION` bumps from 2 to 3, invalidating existing checkpoints. A new `toneScore` field is added to `ScoredCandidate` (the existing `llmScore` field is left untouched).
- **Enrich engagement signals with emotion data**: `ContentItemTracker` gains an `extractEmotions` dependency that runs alongside `extractTopics`. Engagement callbacks carry emotion data, enabling the tone preference learning loop.
- **Expand IndexedDB schema**: `DB_VERSION` bumps from 4 to 5 with a new `emotionPreferences` object store for tone preference persistence.
- **Wire tone profile persistence**: The stubbed `loadProfile`/`saveProfile` in auto-interactions get real IndexedDB-backed implementations.

## Capabilities

### New Capabilities
- `tone-classification`: Local emotion classification using go_emotions model — classifier factory, emotion-to-profile mapping utilities, web worker for offscreen execution, and the `ToneProfile` type system (28 emotion labels, formality/verbosity/sentiment derivation)
- `tone-preferences`: Learnable tone preference tracking with IndexedDB persistence, exponential decay (90-day half-life), and cosine-similarity-based tone scoring for recommendation candidates

### Modified Capabilities
- `auto-interactions`: ToneProfiler replaces `llmAnalyzeTone` with local `classifyTone`; ToneProfile shape changes (drops `commonPhrases`, adds `emotions`/`dominantEmotions`); reply prompt template uses emotion labels; profile storage moves from stubs to real IndexedDB persistence
- `recommendation-engine`: Scoring formula adds `toneScore` as 4th signal (weight 0.20, rebalancing others); `SCORER_VERSION` bumps 2→3; `ScoredCandidate` gains `toneScore` field; `ScorerDeps` gains `computeToneScore` dependency
- `content-item-engagement`: `ContentItemTrackerDeps` gains `extractEmotions` dependency; `ContentItem` gains `emotions` field; engagement callbacks carry emotion data; extraction runs in parallel with existing `extractTopics`
- `indexed-storage`: `DB_VERSION` bumps 4→5; new `emotionPreferences` object store with `id` keyPath and `timestamp` index

## Impact

- **Code**: New `src/infra/tone/` module (types, classifier, mapper, worker, preference tracker, profile storage). Updates to `auto-interactions` feature (tone-profiler, reply-generator, index), `recommendation` infra (scorer, candidate-gen), `engagement` infra (content-item-tracker), `memory` infra (stores), `offscreen` wiring, and `background` handlers.
- **APIs/Interfaces**: `ToneProfile` shape change is breaking for any consumer. `ScoredCandidate` gains a field. `ContentItem` gains a field. `ScorerDeps` and `ContentItemTrackerDeps` gain new dependency functions.
- **Dependencies**: No new npm dependencies — `@xenova/transformers` is already present. The go_emotions model (~125MB quantized INT8) downloads on first use.
- **Performance**: Model cold-start takes 20-40s (first download + init). Inference ~80-150ms/paragraph thereafter. Memory isolated in dedicated web worker. Graceful degradation when model not loaded (toneScore defaults to 0).
- **Storage**: New IndexedDB object store for emotion preferences. Profile persistence moves from stubs to real storage.
