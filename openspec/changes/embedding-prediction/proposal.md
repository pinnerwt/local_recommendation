## Why

The predictive-preload Predictor asks an LLM to output confidence floats (`-1` to `1`), which is unreliable — LLMs have no math tooling and hallucinate these scores. The codebase already has embedding-based scoring infrastructure (`denseCosineSimilarity`, `topicPreferenceStore.score()`, local `all-MiniLM-L6-v2` embedder) that provides mathematically grounded similarity scores. Similarly, the recommendation engine's `batchLlmScore` in Stage 2 adds latency and unreliability for the same reason.

## What Changes

- **BREAKING**: Prediction scoring replaces LLM confidence generation with embedding cosine similarity + topic preference weighted scoring (`pageSimilarity × 0.6 + preferenceScore × 0.4`)
- **BREAKING**: `PredictorDeps.llmPredict` replaced with embedding-based deps (`embedTexts`, `scoreTopics`)
- **BREAKING**: `ScorerDeps.batchLlmScore` removed from recommendation engine; scorer weights redistributed from `0.3/0.2/0.2/0.3` to `0.5/0.25/0.25`
- Page topic extractor exposes cluster embeddings via new `extractTopicClusters()` method (used by embedding-based predictor)
- Pre-summarizer reduced from top 3 to top 1 (LLM calls drop from 4+ to 1)
- Bubble UI shows title-only for prediction items 2-3 (only top-1 gets prose summary)
- `BubbleItem.summary` becomes optional; items without summaries render without empty whitespace
- `scoreCandidatesWithLlm` helper and its wiring removed from `handlers.ts` and `offscreen/main.ts`
- `ScoredCandidate.llmScore` kept at `0` for backward compatibility; stale checkpoints invalidated via version constant
- Short/generic anchor text filtered before embedding (min 8 chars, skip "Read more", "Click here", "→", etc.)

## Capabilities

### New Capabilities

_(none — all changes modify existing capabilities)_

### Modified Capabilities

- `predictive-preload`: Prediction scoring mechanism changes from LLM-generated confidence to embedding cosine similarity. Pre-summarization limit drops from 3 to 1. Bubble display allows items without summaries (title-only for items 2-3). Link text quality filtering added before scoring.
- `recommendation-engine`: Stage 2 scoring removes LLM batch scoring (`batchLlmScore`). Scoring weights redistribute to `0.5 relevance + 0.25 recency + 0.25 engagement`. Checkpoint versioning added for backward-compatible invalidation.

## Impact

- **Predictive-preload module** (`src/features/predictive-preload/`): `predictor.ts`, `index.ts`, `pre-summarizer.ts`, `up-next-bubble.ts`, `page-topic-extractor.ts` — all modified
- **Recommendation engine** (`src/infra/recommendation/`): `scorer.ts` — interface and scoring formula change
- **Background handlers** (`src/entrypoints/background/handlers.ts`): `scoreCandidatesWithLlm` removed
- **Offscreen worker** (`src/entrypoints/offscreen/main.ts`): inline `batchLlmScore` wiring removed
- **Interfaces**: `PredictorDeps` breaking change (new deps shape), `ScorerDeps` breaking change (`batchLlmScore` removed), `BubbleItem.summary` becomes optional
- **LLM call reduction**: Prediction calls eliminated entirely (0 down from 3+), only 1 summarization call remains
- **Test impact**: All tests in `predictive-preload.test.ts`, `page-topic-extractor.test.ts`, `engine.test.ts`, `integration.test.ts` require updates
