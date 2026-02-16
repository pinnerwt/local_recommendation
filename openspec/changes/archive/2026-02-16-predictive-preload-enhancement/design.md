## Context

The predictive-preload feature predicts which page the user will visit next and pre-summarizes it. Currently it has three structural weaknesses:

1. **Dead history integration**: `getHistory()` in `PredictorDeps` is stubbed as `async () => []`, so the +0.02 history boost in `Predictor.predict()` never fires.
2. **Post-hoc boosting instead of enriched context**: The Predictor applies small fixed-value confidence boosts (+0.05 for outgoing links, +0.02 for history) after the LLM returns predictions. The LLM itself has no awareness of user interests.
3. **Fake page content**: `PreSummarizer.fetchAndExtract()` sends the URL to the LLM and asks it to guess what content exists there. No actual page fetch occurs.

The codebase follows a consistent dependency-injection pattern: each module declares a `*Deps` interface, and the wiring site (typically `index.ts` or `background/index.ts`) constructs instances with concrete implementations. Messaging goes through a typed `ProtocolMap` in `contracts.ts` with handlers registered in `handlers.ts` via a `MessageRegistrar` function.

IndexedDB is at DB_VERSION 2 with 7 stores (signals, history, pageSummaries, temporalPatterns, feedback, embeddings, trendingContent). The `db.ts` upgrade handler uses `if (!db.objectStoreNames.contains(...))` guards for safe migrations.

## Goals / Non-Goals

**Goals:**
- Give the LLM rich user-interest context (topic preferences with signed weights) so it can make better predictions
- Learn user interests implicitly from per-item engagement (dwell, click, dismiss, scroll-past) without manual configuration
- Use local embeddings for semantic topic similarity so the system works offline without remote API calls
- Fetch actual page content for pre-summarization instead of guessing from URLs
- Remove dead code (stubbed `getHistory`, unused boosting logic)

**Non-Goals:**
- Modifying the recommendation pipeline (`scorer.ts`, `pipeline.ts`, `candidate-gen.ts`, `filter.ts`)
- Adding time-based decay to topic preferences (feedback mechanism IS the correction)
- Supporting remote embedding APIs
- Changing the bubble UI, `Prediction`/`PreSummary` output interfaces, or `up-next-bubble.ts`/`pre-summarizer.ts` directly
- Cloud sync for topic preferences

## Decisions

### D1: Transformers.js in Web Worker, not offscreen document

**Choice**: Load `all-MiniLM-L6-v2` via `@xenova/transformers` in a dedicated Web Worker.

**Alternatives considered**:
- **Offscreen document**: The codebase already uses `OffscreenManager` for the recommendation pipeline. However, offscreen documents are shared resources — only one can exist at a time. Embedding operations are latency-tolerant (topic inserts are batched) and don't need DOM access, so a Worker is sufficient and avoids contention with the recommendation pipeline.
- **Main thread**: Blocks content script rendering. Ruled out.
- **Background service worker directly**: MV3 service workers can terminate; a dedicated Worker spawned from the background context persists while the background is alive and doesn't block message handling.

**Rationale**: Web Workers are the standard isolation mechanism for CPU-bound work in extensions. The `all-MiniLM-L6-v2` model is ~23MB, uses WASM backend, and produces 384-dim vectors. Loading happens lazily on first `initialize()` call. Transformers.js caches the model via Cache API automatically, so subsequent loads are fast.

### D2: New `TopicPreferenceStore` module, not extending `FeedbackTracker`

**Choice**: Create a new `TopicPreferenceStore` in `src/infra/recommendation/` with its own `TopicPreferenceStoreDeps` interface.

**Alternatives considered**:
- **Extend `FeedbackTracker`**: It has signed scoring, but uses in-memory storage with time-based decay (30-day half-life). Our requirements explicitly exclude decay, and we need IndexedDB persistence with embedding vectors. The data models are fundamentally different.
- **Add to existing `embeddings` store**: The existing store holds sparse `Record<string, number>` topic vectors for user profiling. Topic preferences use dense `number[]` vectors (384-dim). Different data model, different access patterns.

**Rationale**: Clean separation. `TopicPreferenceStore` follows the same dep-injection pattern as `CandidateGenerator` — takes a `Deps` interface with `embed`, `loadAll`, `save`, `remove`. Pure logic module with no scheduling concerns.

### D3: Dense cosine similarity function separate from `scorer.ts`

**Choice**: Implement `denseCosineSimilarity(a: number[], b: number[]): number` inside `topic-preference-store.ts`.

**Alternatives considered**:
- **Reuse `scorer.ts:cosineSimilarity`**: That function operates on sparse `Record<string, number>` vectors. Dense `number[]` arrays need a different implementation (dot product of pre-normalized unit vectors = just the dot product).

**Rationale**: Pre-normalized vectors from the embedder mean cosine similarity reduces to a dot product. Different enough from sparse similarity to warrant its own function rather than overloading the existing one.

### D4: Dedup via embedding similarity > 0.95, not string matching

**Choice**: When inserting a new topic, embed it and compare against all stored embeddings. If cosine similarity > 0.95 with an existing topic, merge (add weights) instead of creating a duplicate.

**Alternatives considered**:
- **Exact string match only**: Would miss "AI model" vs "artificial intelligence" as the same concept.
- **Lower threshold (e.g., 0.8)**: Would incorrectly merge distinct but related topics.

**Rationale**: 0.95 is a conservative threshold that catches near-identical phrasings while preserving genuinely different topics. Weight merging (additive) means repeated positive signals on the same concept accumulate regardless of phrasing.

### D5: Weighted mean of top-3 for unknown topic scoring

**Choice**: When scoring a topic with no exact match in the store, embed it and compute `Σ(similarity_i × weight_i) / K` over the top-3 most similar stored topics.

**Alternatives considered**:
- **Nearest-neighbor only (K=1)**: Too sensitive to outliers.
- **All-neighbors weighted**: Noisy — distant topics with large weights would distort the score.
- **Return 0 for unknown**: Loses the benefit of semantic similarity entirely.

**Rationale**: K=3 balances robustness with locality. The denominator is K (not sum of similarities), keeping scores in the same scale as stored weights.

### D6: `chrome.alarms` for batch processing, buffer in `chrome.storage.local`

**Choice**: Engagement events buffer in-memory AND persist to `chrome.storage.local`. A `chrome.alarms` alarm fires every 5 minutes to process the batch.

**Alternatives considered**:
- **`setInterval`**: Not MV3-compatible — service worker terminates.
- **Process on every event**: Expensive — each event would trigger embedding + IndexedDB write.
- **In-memory buffer only**: Lost on service worker termination.

**Rationale**: This follows the existing alarm pattern in `background/index.ts` (e.g., `job:memory-cleanup`, `job:memory-sync`). Buffer persistence to `chrome.storage.local` ensures events survive worker termination. The batch processor restores its buffer from storage on startup.

### D7: Per-visible-content-item tracking via IntersectionObserver

**Choice**: Use `IntersectionObserver` to track which content items enter/leave the viewport, with dwell-time thresholds (>3s positive, <1s negative).

**Alternatives considered**:
- **`getBoundingClientRect` polling**: Already used in `content-filter/index.ts:240-252`. Works but less efficient than IntersectionObserver for continuous tracking.
- **Page-level tracking**: Too coarse — a page might contain 20 content items with different topics.

**Rationale**: IntersectionObserver is the standard API for viewport tracking. Per-item granularity follows the proven `FeedSignalReporter` pattern from discovery-feed. Topics are extracted via LLM once per item on first visibility, then cached.

### D8: Real page fetch via background tab with content extraction

**Choice**: `fetchPageViaTab` handler creates a background tab, waits for load (10s timeout), executes script to extract `innerText`, truncates to 8000 chars, closes tab in a `finally` block.

**Alternatives considered**:
- **`fetch()` from background**: Doesn't execute JavaScript — many pages render content client-side.
- **Offscreen document fetch**: Adds offscreen contention.
- **Keep URL-guessing approach**: Summaries would remain inaccurate.

**Rationale**: Background tabs execute the full page lifecycle including JS rendering, producing real content. The existing `fetchPageContent` in `handlers.ts` already demonstrates `executeScript` + `innerText` extraction. URL-based fallback when fetch fails preserves graceful degradation.

### D9: Topic preferences in `PredictionContext`, not as a separate LLM call

**Choice**: Add `topicPreferences?: Record<string, number>` to `PredictionContext` and include it in the LLM prompt alongside links and page topics.

**Alternatives considered**:
- **Separate LLM call to score predictions by preference**: Double the LLM calls per prediction cycle.
- **Post-hoc scoring**: This is exactly what we're removing.

**Rationale**: The LLM can reason about preferences holistically within a single call. Including preferences in context lets it weigh "user likes AI topics" against "this link is about cooking" naturally. Single call = lower latency and token cost.

## Risks / Trade-offs

**[Model size ~23MB]** → The all-MiniLM-L6-v2 model is ~23MB. Transformers.js caches it via Cache API after first download. First load may be slow on poor connections. Mitigation: lazy loading — model only initializes when first embedding is needed, not at extension startup.

**[Embedding computation cost]** → Embedding a topic string takes ~50-100ms per call. Mitigation: batch processing means embeddings happen in bulk during the 5-minute alarm cycle, not on the hot path. Topic scores for prediction use pre-computed stored embeddings.

**[IntersectionObserver reliability]** → Some pages may have unusual layouts where IntersectionObserver doesn't fire as expected. Mitigation: fallback content item selectors (`article`, `[role="article"]`, `.post`, `.card`) and graceful degradation (no tracking = no preference updates, predictions still work).

**[Background tab for page fetch]** → Creating tabs has overhead and the page might be slow to load. Mitigation: 10s timeout, tab cleanup in `finally` block, URL-based fallback when fetch fails. Tabs are created with `active: false` to avoid stealing focus.

**[DB migration from v2 → v3]** → Existing users need a non-destructive migration. Mitigation: the upgrade handler uses `if (!db.objectStoreNames.contains('topicPreferences'))` guard, consistent with existing migration pattern. No existing stores are modified.

**[Empty preference store on first use]** → New users have no preferences. Mitigation: `score()` returns 0 for unknown topics with an empty store. The LLM receives an empty or absent `topicPreferences` field and proceeds normally. Preferences build up organically from engagement.

**[Model version invalidation]** → If the embedding model changes, stored vectors become incompatible. Mitigation: `modelId` stored alongside each embedding record. `invalidateOnModelChange()` clears embeddings (preserving topics + weights) when model differs; re-embedding happens on next access.
