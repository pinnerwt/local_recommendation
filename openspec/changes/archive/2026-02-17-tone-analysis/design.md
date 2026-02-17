## Context

The auto-interactions feature currently uses LLM calls (`sendMessage('requestCompletion')`) to analyze tone from user-authored text. The `ToneProfiler` sends collected texts to the LLM, parses a JSON response into a `ToneProfile` with `{formality, verbosity, sentiment, commonPhrases}`, and uses it to guide reply generation. This approach costs API tokens per analysis, adds 1-3s latency, and fails when offline.

The recommendation engine scores candidates with three signals: relevance (VectorStore), recency (24h half-life), and engagement (dwell time). Tone is not a scoring signal — the system cannot learn that a user prefers curious/analytical content over sensational content.

The `@xenova/transformers` library is already a dependency (used for `all-MiniLM-L6-v2` embeddings). The offscreen document pattern and web worker pattern are established via `embedding-worker.ts` and `local-embedder.ts`.

## Goals / Non-Goals

**Goals:**
- Replace all LLM calls for tone analysis with a local go_emotions classifier (~80-150ms vs 1-3s)
- Learn which emotional tones the user gravitates toward from engagement signals
- Integrate tone as a 4th scoring signal in the recommendation pipeline
- Maintain graceful degradation when model is loading or unavailable

**Non-Goals:**
- WebGPU acceleration (WASM CPU only for v1)
- New UI for model download progress, emotion visualization, or emotion-based filter controls
- Re-tuning existing relevance/recency/engagement weights — only adding the tone term
- New platform support in auto-interactions (GitHub + LinkedIn only)
- Changes to ReplyGenerator logic beyond the prompt template
- Merging extractEmotions into extractTopics on ContentItemTracker

## Decisions

### 1. Dedicated web worker for tone classifier

**Decision**: Run go_emotions in its own web worker within the offscreen document, separate from the embedding worker.

**Alternatives considered**:
- *Shared thread with embedder*: Simpler wiring, but risks OOM (two ~125MB models in one thread) and blocks embeddings during tone inference.
- *Service worker direct*: Forbidden by Chrome MV3 — service workers lack WebAssembly support needed by `@xenova/transformers`.

**Rationale**: Memory isolation. The embedding model (`all-MiniLM-L6-v2`, ~23MB) and tone model (`roberta-base-go_emotions`, ~125MB) have different lifecycles. A crashed tone worker does not affect embeddings. Each worker manages its own lazy-loading independently.

### 2. Factory pattern with lazy-loading (following createLocalEmbedder)

**Decision**: `createLocalToneClassifier(deps)` returns `{classify, isReady, initialize}` — mirroring `createLocalEmbedder` exactly.

**Alternatives considered**:
- *Class-based*: More familiar to OOP developers, but `createLocalEmbedder` is the canonical pattern in this codebase.
- *Eager loading*: Simpler but blocks startup for 20-40s on first model download.

**Rationale**: Consistency with the established embedding factory. The `initPromise` guard prevents duplicate model loads. Lazy initialization means the 125MB model download only happens when classification is first needed, not at extension startup.

### 3. IndexedDB persistence for tone preferences (not in-memory like FeedbackTracker)

**Decision**: `TonePreferenceTracker` persists entries to the new `emotionPreferences` IndexedDB store via injected deps.

**Alternatives considered**:
- *In-memory only (like FeedbackTracker)*: Simpler, but 90-day half-life means entries must survive extension restarts and browser updates. In-memory data is lost on every service worker termination.
- *chrome.storage.local*: Available in service worker, but 10MB quota is tight for potentially thousands of preference entries over 90 days.

**Rationale**: IndexedDB has no practical size limit, supports indices for efficient querying, and the `emotionPreferences` store is accessed from the offscreen document where IndexedDB is fully available. The existing `stores.ts` schema pattern makes adding a new store trivial.

### 4. Cosine similarity for toneScore (range [-1, 1])

**Decision**: `computeToneScore` computes cosine similarity between the candidate's emotion vector and the user's learned preference vector. Returns [-1, 1].

**Alternatives considered**:
- *Dot product*: Unbounded, hard to normalize across candidates.
- *Euclidean distance*: Always positive, can't naturally express "mismatch should penalize."
- *Normalized to [0, 1]*: Loses the ability to actively penalize mismatched content.

**Rationale**: Cosine similarity is the standard measure for comparing sparse emotion vectors. The [-1, 1] range means: +1 = perfect match to preferences, 0 = no opinion, -1 = active mismatch. At 0.20 weight, a perfect mismatch (-1) subtracts 0.20 from total score — enough to demote but not catastrophically bury content.

### 5. No hardcoded emotion→quality mapping — purely learned

**Decision**: The system does NOT assign inherent quality to emotions (e.g., "joy=good, anger=bad"). Quality is learned exclusively from user engagement patterns.

**Alternatives considered**:
- *Sentiment-based heuristic*: Map positive emotions → higher quality. Simple but wrong — a user who reads investigative journalism benefits from "anger" and "disgust" content about corruption.
- *Configurable presets*: Let users pick emotion preferences in settings. Adds UI complexity for a signal that works better when learned passively.

**Rationale**: This mirrors how `FeedbackTracker` works for topics — it doesn't declare any topic "good" or "bad," it learns from engagement. The tone preference system follows the same principle: positive engagement with angry content teaches the system the user values anger; negative engagement with joyful content teaches the opposite.

### 6. New toneScore field alongside existing llmScore

**Decision**: Add `toneScore: number` to `ScoredCandidate`. Leave `llmScore` at 0 untouched.

**Alternatives considered**:
- *Repurpose llmScore*: Tempting since it's always 0, but `llmScore` is referenced in filter, pipeline, engine test, and offscreen main. Changing its semantics is a wider blast radius than adding a new field.

**Rationale**: Additive change is safer. The `llmScore` field can be removed in a future cleanup. No consumer needs to be updated for the new field since `toneScore` is additional, not replacing.

### 7. Parallel extractEmotions and extractTopics (not merged)

**Decision**: `ContentItemTrackerDeps` gets `extractEmotions` as a separate function from `extractTopics`. Both run via `Promise.all`.

**Alternatives considered**:
- *Merged function returning {topics, emotions}*: Fewer dependency injections, but couples two independent pipelines — topic extraction is LLM-based while emotion extraction is local model-based.

**Rationale**: Separate pipelines have independent failure modes. If the tone model isn't loaded yet, topic extraction still works. If LLM is down, emotion extraction still works. The `ensureEmotions` pattern mirrors `ensureTopics` — same lazy-extract + dedup guard.

### 8. Scoring weight rebalance: 0.40/0.20/0.20/0.20

**Decision**: Reduce relevance from 0.50→0.40, recency from 0.25→0.20, engagement from 0.25→0.20, add tone at 0.20. Weights sum to 1.0.

**Alternatives considered**:
- *Keep existing weights, add tone on top (>1.0 sum)*: Breaks the normalized scoring assumption.
- *Lower tone to 0.10*: Too weak — users wanting emotionally relevant content would see minimal personalization.
- *Higher tone at 0.30*: Over-indexes on tone when preferences are sparse early on. Graceful degradation at 0 already handles cold start.

**Rationale**: Relevance remains dominant at 0.40 (most important signal). The other three signals share 0.20 each — roughly equal secondary importance. When tone preferences are empty, toneScore=0 and the effective weights become 0.40/0.20/0.20/0.00 (normalized 0.50/0.25/0.25 equivalent to current behavior).

### 9. 90-day half-life for tone preferences (vs. 30-day for topics)

**Decision**: Tone preferences decay with `Math.pow(0.5, ageMs / TONE_HALF_LIFE_MS)` where TONE_HALF_LIFE_MS = 90 days.

**Alternatives considered**:
- *30 days (same as FeedbackTracker)*: Tone is more stable than topic interest. A user's preference for analytical vs. emotional content changes slowly compared to trending topics.
- *No decay*: Risks stale preferences from years ago dominating.

**Rationale**: Emotional style preferences change slowly. A user who prefers curious/analytical content likely maintains that preference for months. The 90-day half-life means a 3-month-old signal still has 50% influence, giving the system a stable baseline while still adapting to shifts.

## Risks / Trade-offs

**[Model download size: ~125MB on first use]** → Graceful degradation. `toneScore` defaults to 0 and `classify` returns `DEFAULT_EMOTION_SCORES` until the model is ready. No user-facing error. The model caches in browser storage after first download.

**[Two ML models in memory simultaneously]** → Isolated web workers. Each model runs in its own worker thread. If the tone worker OOMs, the embedding worker is unaffected. Worst case: browser reclaims the tone worker's memory and it reinitializes on next request.

**[Breaking ToneProfile shape change]** → All consumers are internal to auto-interactions and recommendation modules. No external API. Tests are updated as part of the implementation. The `commonPhrases` field was only used in the LLM prompt template, which is also being updated.

**[SCORER_VERSION bump invalidates checkpoints]** → Expected behavior. Version 2 checkpoints are discarded and scoring restarts from scratch. This is a one-time cost per user — subsequent scoring uses version 3 checkpoints.

**[Cold-start: empty tone preferences produce toneScore=0]** → By design. The recommendation formula gracefully degrades to effectively 0.50r + 0.25rec + 0.25eng when no tone data exists. Preferences accumulate organically as the user browses.

**[ContentItemTracker text already truncated to 500 chars]** → Within go_emotions' 512-token limit. No chunking strategy needed for v1. Longer texts are already truncated before reaching the tracker.
