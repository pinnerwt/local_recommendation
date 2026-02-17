## 1. Foundation — Types and Schema

- [x] 1.1 Create `src/infra/tone/types.ts` with EMOTION_LABELS (28 go_emotions labels), EmotionScores type, ToneProfile interface (formality, verbosity, sentiment, emotions, dominantEmotions — no commonPhrases), DEFAULT_TONE_PROFILE, DEFAULT_EMOTION_SCORES, ToneClassifierDeps, and TonePreferenceEntry. TDD: write `types.test.ts` first asserting shape, label count, and default values.
- [x] 1.2 Bump DB_VERSION from 4 to 5 in `src/infra/memory/stores.ts`. Add `emotionPreferences` object store with keyPath `id` and `by-timestamp` index on `timestamp`. Add EmotionPreferenceRecord type to MemoryDBSchema. TDD: extend `stores.test.ts` asserting DB_VERSION=5 and store creation.

## 2. Core Modules (all depend on 1.1/1.2)

- [x] 2.1 Create `src/infra/tone/tone-classifier.ts` — `createLocalToneClassifier(deps)` factory returning `{classify, isReady, initialize}`. Follow `createLocalEmbedder` pattern: lazy-loading with initPromise guard, `deps.loadModel()` returns classification pipeline, `classify(text)` returns EmotionScores. Graceful degradation: return DEFAULT_EMOTION_SCORES on failure. TDD: write `tone-classifier.test.ts` with mocked loadModel. (depends: 1.1)
- [x] 2.2 Create `src/infra/tone/tone-preference-tracker.ts` — `TonePreferenceTracker` class following `FeedbackTracker` pattern. `record(entry)`, `getEntries()`, `getEmotionScores(now)` with exponential decay (90-day half-life). Positive entries contribute +weight, negative -weight, per emotion proportional to score. `save(deps)`/`load(deps)` for IndexedDB persistence. TDD: write `tone-preference-tracker.test.ts`. (depends: 1.1, 1.2)
- [x] 2.3 Create `src/infra/tone/tone-profile-storage.ts` — `createToneProfileStorage(deps)` returning `{load, save}`. Stores ToneProfile to `emotionPreferences` store under key `'currentProfile'`. TDD: write `tone-profile-storage.test.ts` asserting round-trip and undefined on empty. (depends: 1.1, 1.2)
- [x] 2.4 Create `src/infra/tone/emotion-mapper.ts` — pure functions: `deriveFormality(emotions)`, `deriveSentiment(emotions)`, `deriveVerbosity(text)`, `extractDominantEmotions(emotions, topK=3)`, `buildToneProfile(emotions, text)`. Extract POSITIVE_EMOTIONS and NEGATIVE_EMOTIONS constants. TDD: write `emotion-mapper.test.ts` with 10+ tests. (depends: 1.1)
- [x] 2.5 Add `extractEmotions: (text: string) => Promise<EmotionScores>` to `ContentItemTrackerDeps` in `src/infra/engagement/content-item-tracker.ts`. Add `emotions` field to `ContentItem`. Add `ensureEmotions` parallel to `ensureTopics` via Promise.all. Graceful degradation: empty emotions on failure. TDD: extend `content-item-tracker.test.ts`. (depends: 1.1)
- [x] 2.6 Add optional `emotions?: Record<string, number>` to `HistoryEntry` and `Candidate` interfaces in `src/infra/recommendation/candidate-gen.ts`. Verify no existing tests break. (depends: 1.1)
- [x] 2.7 Update `src/features/auto-interactions/reply-generator.ts` type to use new ToneProfile (with emotions, no commonPhrases). Update prompt template in `src/features/auto-interactions/index.ts` to include dominant emotion labels. TDD: update ReplyGenerator tests in `auto-interactions.test.ts`. (depends: 1.1)

## 3. Integration (depend on Wave 2 modules)

- [x] 3.1 Rewrite `src/features/auto-interactions/tone-profiler.ts` — replace `llmAnalyzeTone` dep with `classifyTone: (text: string) => Promise<EmotionScores>` and `buildProfile` dep from emotion-mapper. `refresh(texts)` classifies each text locally, averages emotions, builds ToneProfile. Update `mergeProfiles` for emotion-based merging. TDD: rewrite ToneProfiler tests in `auto-interactions.test.ts`. (depends: 2.1, 2.4)
- [x] 3.2 Add `toneScore: number` to `ScoredCandidate` and `computeToneScore: (candidate: Candidate) => Promise<number>` to `ScorerDeps` in `src/infra/recommendation/scorer.ts`. Bump SCORER_VERSION to 3. Update formula: `0.40 * relevanceScore + 0.20 * recencyScore + 0.20 * engagementPrediction + 0.20 * toneScore`. Leave llmScore untouched. TDD: update/extend `engine.test.ts`. (depends: 2.2, 2.6)
- [x] 3.3 Pass `emotions` field through from HistoryEntry to Candidate in `src/infra/recommendation/candidate-gen.ts` generate(). TDD: extend candidate-gen tests. (depends: 2.6)
- [x] 3.4 Create `src/infra/tone/tone-worker.ts` — web worker following `embedding-worker.ts` pattern. Loads `SamLowe/roberta-base-go_emotions` via `@xenova/transformers` pipeline with `quantized: true`. Message protocol: `{type: 'classify', id, text}` → `{type: 'result', id, emotions}` or `{type: 'error', id, message}`. TDD: write `tone-worker.test.ts` with mocked pipeline. (depends: 2.1)

## 4. Feature Wiring (depend on Wave 3)

- [x] 4.1 Rewrite `src/features/auto-interactions/index.ts` — remove LLM-based `llmAnalyzeTone` function and `extractJsonFromLlm` import. Wire `classifyTone` to local classifier via offscreen messaging. Wire `loadProfile`/`saveProfile` to real IndexedDB storage from tone-profile-storage. Keep ReplyGenerator LLM call intact. TDD: update module wiring tests in `auto-interactions.test.ts`. (depends: 2.3, 2.7, 3.1)
- [x] 4.2 Add `offscreen:classifyTone` message handler to offscreen wiring (`src/infra/offscreen/offscreen-wiring.ts`). Spawn tone worker lazily on first classify request. Forward requests to tone worker, return emotion scores. Update `src/entrypoints/offscreen/main.ts` to initialize alongside embedder. TDD: extend offscreen wiring tests. (depends: 3.4)

## 5. Background Handlers (depends on most tasks)

- [x] 5.1 Wire all tone dependencies in `src/entrypoints/background/handlers.ts` — initialize TonePreferenceTracker with IndexedDB deps, wire `extractEmotions` on ContentItemTracker to offscreen `classifyTone`, wire `computeToneScore` on RecommendationScorer (cosine similarity between candidate emotions and user preferences, range [-1, 1]), extend engagement event processing to update TonePreferenceTracker when emotions present. TDD: write/extend integration tests. (depends: 2.2, 2.5, 3.2, 4.1, 4.2)

## 6. Verification

- [x] 6.1 Run `bun test src/infra/tone/` — 58 pass, 0 fail
- [x] 6.2 Run `bun test src/features/auto-interactions/` — 23 pass, 0 fail
- [x] 6.3 Run `bun test src/infra/recommendation/` — 72 pass, 0 fail
- [x] 6.4 Run `bun test src/infra/engagement/` — 17 pass, 0 fail
- [x] 6.5 Run `bun test` — 1177 pass, 0 fail (full suite green)
- [x] 6.6 Verify no `llmAnalyzeTone` references remain in codebase — clean
- [x] 6.7 Verify no `commonPhrases` in ToneProfile or test fixtures — only negative assertion in test (correct)
- [x] 6.8 Verify no `@xenova/transformers` imports in service worker files — only pre-existing embedder import (not tone-related)
- [x] 6.9 Verify SCORER_VERSION === 3 and scoring formula weights sum to 1.0 — confirmed (0.40+0.20+0.20+0.20)
