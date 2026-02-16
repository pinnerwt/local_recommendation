## Context

The predictive-preload feature predicts which page the user will visit next, pre-fetches it, and shows an "Up Next" bubble. Two internal subsystems feed this:

1. **Topic preference scoring** — `TopicPreferenceStore` maintains per-topic weights in IndexedDB. Engagement events (positive/negative) flow through `PreferenceBatchProcessor` → `adjustWeight()`. Currently uses additive `existing.weight + delta` — unbounded, no decay, can't detect interest shifts.

2. **Page topic extraction** — `extractPageTopics()` is an inline function in `predictive-preload/index.ts` that does word-frequency on `document.body.textContent`. No stopwords, no content filtering, no semantic understanding. Noisy output pollutes the LLM prediction context.

The `TopicPreferenceStore` already has EMA constants (`ALPHA_CHANGE = 0.13`, `ALPHA_REINFORCE = 0.048`) and direction-aware logic in `adjustWeight()` and `insert()` — this was implemented in a prior change. The CUSUM detector module (`cusum-detector.ts`) also exists with passing tests. What remains is wiring CUSUM into the batch processor and building the page topic extractor.

## Goals / Non-Goals

**Goals:**
- Wire CUSUM change-point detection into `PreferenceBatchProcessor` with `chrome.storage.local` persistence
- Build standalone page topic extractor with ExtractionPlan content filtering, stopwords, bigrams, and local MiniLM embedding clustering
- Replace inline `extractPageTopics()` in `predictive-preload/index.ts` with the new module
- Full TDD coverage for all new code

**Non-Goals:**
- Per-topic CUSUM instances (global only for V1)
- Remote LLM calls for topic extraction
- UI-visible changes from CUSUM detection
- Changes to `getPreferenceProfile()` return type
- Changes to content-item-tracker's LLM-based `extractTopics()` (Path B)
- Consolidation of stopword lists across features
- Queue/semaphore for embed worker
- Dedup threshold tuning (keep 0.95)

## Decisions

### Decision 1: CUSUM integration point — batch-level net signal

**Choice:** Feed CUSUM the net signal direction of the entire batch (`positiveCount - negativeCount`, normalized), not per-event.

**Why:** Per-event CUSUM would trigger on individual noisy signals. Batch-level aggregation provides a smoother signal — if 8 of 10 events are negative, the batch clearly shifts negative. The batch processor already iterates events sequentially; computing a net direction is trivial.

**Alternative considered:** Per-event CUSUM feeding — rejected because alternating positive/negative events within a single batch would cause noisy gPlus/gMinus accumulation without meaningful detection.

### Decision 2: CUSUM alpha boost is 2x, batch-scoped

**Choice:** When CUSUM triggers, boost alpha by 2x for the remaining events in the current batch only. Does not persist beyond the batch.

**Why:** The boost is a transient signal accelerator, not a permanent mode change. 2x provides meaningful detection speedup without destabilizing weights. Batch-scoping ensures the boost is bounded in duration — even if CUSUM stays triggered, the next batch starts with normal alpha.

**Alternative considered:** Persistent boost until CUSUM resets — rejected because it could over-amplify a single detection event across many subsequent batches.

### Decision 3: CUSUM deps as interface extension

**Choice:** Extend `PreferenceBatchDeps` with `getCusumState()` / `persistCusumState()` as optional deps with fallback defaults.

**Why:** Follows the existing dependency injection pattern used for `getBufferedEvents`/`clearBuffer`/`persistBuffer`. Handler wiring in `handlers.ts` provides the `chrome.storage.local` implementations. Making them optional preserves backward compatibility with existing tests that don't provide CUSUM deps.

**Implementation:**
```typescript
// Add to PreferenceBatchDeps:
getCusumState?: () => Promise<{ gPlus: number; gMinus: number } | undefined>;
persistCusumState?: (state: { gPlus: number; gMinus: number }) => Promise<void>;
```

### Decision 4: Page topic extractor as dependency-injected module

**Choice:** `createPageTopicExtractor(deps)` and `createEmbeddingPageTopicExtractor(deps)` factory functions with injected `getTextContent`, `getContentSelector`, `getStripSelectors`, and `embed` deps.

**Why:** Dependency injection enables testing without real DOM or real embedding model. The `getTextContent` dep replaces `document.body.textContent` access. The `getContentSelector`/`getStripSelectors` deps pull from the active ExtractionPlan. The `embed` dep reuses the already-loaded MiniLM model via message passing.

**Alternative considered:** Direct DOM access with JSDOM in tests — rejected because it's heavier and the plan explicitly requires DI for testability.

### Decision 5: Greedy clustering with cosine threshold 0.7

**Choice:** Greedy single-pass clustering: iterate candidates, merge into first cluster with cosine similarity > 0.7, or start a new cluster. Pick cluster representative by highest TF-IDF score. Return top 5 by cluster size.

**Why:** O(n²) in the worst case but n ≤ 20 candidates, so max 190 cosine comparisons — trivially fast. Greedy is deterministic and simple. The 0.7 threshold is intentionally looser than the dedup threshold (0.95) because we want to group related-but-not-identical terms ("machine learning" and "deep learning").

**Alternative considered:** K-means clustering — rejected because it requires choosing k upfront, is non-deterministic, and adds complexity for no benefit with ≤20 items.

### Decision 6: Reuse `denseCosineSimilarity` from topic-preference-store

**Choice:** Import and reuse the existing `denseCosineSimilarity()` function for embedding clustering comparisons.

**Why:** Already tested, already exported. Avoids code duplication. The function is a simple dot product on pre-normalized vectors.

### Decision 7: Stopwords are copied, not shared

**Choice:** The page topic extractor maintains its own STOPWORDS set, copied from and expanded beyond the existing lists in `content-filter` and `intent-labeling`.

**Why:** The plan explicitly forbids consolidation of stopword lists (out of scope). Each feature's stopword needs may diverge over time. Copying avoids cross-module coupling.

## Risks / Trade-offs

**[Risk] EMA weight magnitude change breaks downstream consumers**
→ Mitigation: Verified that test fixtures already use weights in 0-2 range. The LLM prompt works on relative differences, not absolute magnitude. `getPreferenceProfile()` return type unchanged.

**[Risk] CUSUM false triggers on naturally bursty engagement patterns**
→ Mitigation: Batch-level net signal smooths individual event noise. Default threshold (4.0) requires sustained directional signals. Global scope (not per-topic) means it only triggers on widespread interest shifts.

**[Risk] Embedding clustering adds latency to page topic extraction**
→ Mitigation: Max 20 candidates × 384-dim embeddings. MiniLM inference for 20 strings is ~100ms on modern hardware. Greedy clustering is O(n²) with n≤20. Total budget: 500ms. Performance guard: skip embedding entirely if < 3 candidates.

**[Risk] Service worker restart loses CUSUM state**
→ Mitigation: State persisted to `chrome.storage.local` after every batch. Loaded on next batch start. Cold start creates fresh detector — acceptable because CUSUM is a secondary optimization.

**[Trade-off] Stopword duplication across 3 modules**
→ Accepted per plan guardrails. Consolidation is a future cleanup task if stopword lists diverge enough to cause maintenance burden.
