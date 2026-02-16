## 1. Expose cluster embeddings from page-topic-extractor

- [ ] 1.1 Write tests for `extractTopicClusters()` in `page-topic-extractor.test.ts`: returns `Array<{ label: string; embedding: number[] }>` with cluster representatives and 384-dim embeddings, respects `MAX_TOPICS` (5) limit, sorted by cluster size descending, returns empty array when no candidates, returns candidates directly when fewer than `MIN_CANDIDATES_FOR_EMBEDDING` (3), existing `extractTopics()` tests still pass unchanged
- [ ] 1.2 Add `extractTopicClusters()` to `EmbeddingPageTopicExtractor` interface and `createEmbeddingPageTopicExtractor` implementation — expose the internal `clusters` array data (`representative` as `label`, `embedding` as `embedding`). Keep existing `extractTopics()` unchanged.
- [ ] 1.3 Verify: `bun test src/features/predictive-preload/page-topic-extractor.test.ts` → all pass

## 2. Reduce pre-summarizer to top-1 only

- [ ] 2.1 Update test "rate-limits to top 3 predictions" in `predictive-preload.test.ts` → change expectation to 1 result. Update test "only summarizes predictions with confidence > 0.3" → expect 1 `fetchAndExtract` call instead of 3.
- [ ] 2.2 Change `MAX_SUMMARIES` from `3` to `1` in `pre-summarizer.ts:18`
- [ ] 2.3 Verify: `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "PreSummarizer"` → all pass

## 3. Remove batchLlmScore from scorer, redistribute weights

- [ ] 3.1 Update scorer tests in `engine.test.ts`: remove `batchLlmScore` from mock deps, rewrite batch scoring test to verify `totalScore = 0.5 * relevanceScore + 0.25 * recencyScore + 0.25 * engagementPrediction`, change all `llmScore` fixture values to `0`, add test for stale checkpoint invalidation via `SCORER_VERSION` mismatch
- [ ] 3.2 Update integration test in `integration.test.ts`: remove `batchLlmScore` mock at line 273
- [ ] 3.3 In `scorer.ts`: remove `batchLlmScore` from `ScorerDeps` interface, remove `batchLlmScore` call at line 80, change weights to `0.5/0.25/0.25`, hardcode `llmScore: 0` in `ScoredCandidate` construction, add `SCORER_VERSION = 2` constant and version-check in checkpoint loading
- [ ] 3.4 Verify: `bun test src/infra/recommendation/engine.test.ts` → all pass
- [ ] 3.5 Verify: `bun test src/test-integration/integration.test.ts` → all pass

## 4. Rewrite predictor with embedding-based scoring

- [ ] 4.1 Rewrite all `describe('Predictor')` tests in `predictive-preload.test.ts`: replace `llmPredict` mocks with `embedTexts` + `scoreTopics` mocks, add tests for scoring formula (`0.6 × pageSimilarity + 0.4 × preferenceScore`), link text filtering (< 8 chars excluded), generic anchor filtering ("Read more", "Click here", "→", "Next", "Previous"), empty outgoing links → empty result, preference-only fallback when no cluster embeddings, dedup/sort/clamp/cap-at-3 preserved
- [ ] 4.2 Rewrite `PredictorDeps` interface: replace `llmPredict` with `embedTexts: (texts: string[]) => Promise<number[][]>` and `scoreTopics: (topics: string[]) => Promise<number>`. Add `clusterEmbeddings: number[][]` to `PredictionContext` (or pass via predict method). Implement scoring formula with `denseCosineSimilarity`, link text quality filtering, dedup/sort/clamp logic (preserve existing behavior).
- [ ] 4.3 Verify: `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "Predictor"` → all pass, zero `requestCompletion` references in `predictor.ts`

## 5. Make bubble summary optional, title-only for items 2-3

- [ ] 5.1 Update bubble tests in `predictive-preload.test.ts`: add test for `BubbleItem` with `summary: undefined` accepted by controller, test `renderBubble` hides summary div when absent, test `renderBubble` shows summary div when present (existing behavior), update wiring test "renders multiple predictions as stacked items" so item 0 has summary and items 1-2 have no summary
- [ ] 5.2 In `up-next-bubble.ts:4`: change `summary: string` → `summary?: string`. In `index.ts renderBubble()` (line 110-113): wrap summary div creation in `if (item.summary)` conditional — only create and append when truthy.
- [ ] 5.3 Verify: `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "Bubble"` → all pass

## 6. Clean up batchLlmScore wiring in handlers.ts and offscreen/main.ts

- [ ] 6.1 In `handlers.ts`: delete `scoreCandidatesWithLlm` helper function (lines 227-264), remove `batchLlmScore` wiring from scorer deps (lines 288-289), clean up unused imports
- [ ] 6.2 In `offscreen/main.ts`: delete inline `batchLlmScore` implementation (lines 49-69), remove from scorer deps, clean up unused imports
- [ ] 6.3 Verify: `lsp_diagnostics` on `handlers.ts` and `offscreen/main.ts` → zero errors

## 7. Rewire index.ts prediction pipeline and initialize() flow

- [ ] 7.1 Update wiring tests in `predictive-preload.test.ts` (`describe('predictive-preload mount/unmount wiring')`): rewrite tests asserting `requestCompletion` prediction calls → assert `embedTexts` calls instead, add test for `requestCompletion` called at most 1 time (summarization only), add test for items 2-3 in bubble without summaries (no `summaryMap.has()` filter), add test for top-1 with prose summary + items 2-3 title-only, add test for graceful degradation when `extractTopicClusters()` returns empty
- [ ] 7.2 In `mount()` (lines 230-277): replace LLM prediction block with embedding-based Predictor deps wiring — supply `embedTexts: (texts) => sendMessage('embedTexts', { texts })` and `scoreTopics` via topic preference store. Pass `clusterEmbeddings` from `topicExtractor.extractTopicClusters()` into prediction context.
- [ ] 7.3 In `initialize()` (lines 175-187): remove `summaryMap.has()` filter, build items from all predictions, top-1 gets `summary: summaryMap.get(p.url)?.summary`, items 2-3 get `summary: undefined`, remove early return on `summaries.length === 0`
- [ ] 7.4 Verify: `bun test src/features/predictive-preload/predictive-preload.test.ts` → all pass (full file)
- [ ] 7.5 Verify: `bun test src/features/predictive-preload/` → all pass (full directory)

## 8. Final verification

- [ ] 8.1 Run full test suite: `bun test` → all pass, zero failures
- [ ] 8.2 Confirm zero `requestCompletion` calls for prediction in predictive-preload (only summarization top-1 remains)
- [ ] 8.3 Confirm `batchLlmScore` fully removed from scorer deps and all wiring sites
