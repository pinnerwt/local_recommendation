## Context

The predictive-preload feature currently uses an LLM to generate confidence scores for outgoing links. The LLM call in `predictor.ts` (wired in `index.ts:230-277`) asks the model to output `[{url, title, confidence}]` where confidence is a float in [-1, 1]. This is unreliable — LLMs hallucinate numeric scores. The recommendation engine's `scorer.ts` also uses `batchLlmScore` for 30% of its scoring formula, adding latency and unreliability.

The codebase already has embedding infrastructure: `denseCosineSimilarity` for dense vector comparison, `topicPreferenceStore.score()` for weighted topic matching, and a local `all-MiniLM-L6-v2` embedder. The `page-topic-extractor.ts` builds cluster objects with embeddings internally (line 132) but only exposes `string[]` labels.

The `initialize()` function in `index.ts:175-183` joins predictions with summaries via `summaryMap.has()` — items without summaries are silently dropped. With pre-summarization limited to top-1, this filter would kill items 2-3.

## Goals / Non-Goals

**Goals:**
- Replace LLM prediction scoring with mathematically grounded embedding cosine similarity
- Reduce LLM calls in predictive-preload from 4+ to 1 (top-1 summarization only)
- Remove `batchLlmScore` from recommendation scorer, redistribute weights
- Show 3 items in bubble: top-1 with prose summary, items 2-3 title-only

**Non-Goals:**
- Changing the `contentTracker` LLM call at `index.ts:330-345` (separate concern)
- Adding embedding cache layer (premature optimization)
- Redesigning checkpoint storage format (just invalidate stale ones)
- Changing the `Prediction` interface shape
- Renaming `cosineSimilarity` in `scorer.ts` (sparse vector function, different from `denseCosineSimilarity`)

## Decisions

### D1: Scoring formula weights — 0.6 page similarity / 0.4 preference

The embedding-based predictor combines two signals:
- **Page similarity** (0.6): cosine similarity between link text embedding and average page cluster embedding
- **Preference score** (0.4): normalized topic preference score from `topicPreferenceStore`

**Why 0.6/0.4 over equal weights?** The current page context is the strongest predictor of "what you'll read next" — a user reading about TypeScript is more likely to click TypeScript-related links than their general preferences suggest. Preferences serve as a secondary tiebreaker.

**Alternative considered: Preference-only scoring.** Rejected because it ignores page context entirely. A user with broad interests (tech + cooking) would get cooking links while reading about React.

**Alternative considered: LLM reranking of embedding results.** Rejected because it reintroduces the LLM-hallucinated-score problem we're solving.

### D2: PredictorDeps interface — `embedTexts` + `scoreTopics` split

Replace `llmPredict: (context: PredictionContext) => Promise<Prediction[]>` with:
```
embedTexts: (texts: string[]) => Promise<number[][]>
scoreTopics: (topics: string[]) => Promise<number>
```

The Predictor class owns the scoring formula internally, receiving only embedding and preference primitives as deps.

**Why split deps over a single `rankLinks`?** Testability. With split deps, tests can mock embeddings and preferences independently to verify the formula. A monolithic `rankLinks` dep would hide the scoring logic behind an opaque interface.

**Why not inject `denseCosineSimilarity` as a dep?** It's a pure math function with no side effects or external dependencies. Importing it directly keeps the dep surface small.

### D3: New `extractTopicClusters()` method vs modifying `extractTopics()`

Add a new method to `EmbeddingPageTopicExtractor` rather than changing `extractTopics()`.

**Why?** `extractTopics()` returns `string[]` and is consumed by the existing `getPageTopics()` function in `index.ts`. Changing its return type would cascade across all callers. The new method returns `Array<{ label: string; embedding: number[] }>` — a superset of information. The internal clustering logic at line 132 already builds the full objects; `extractTopicClusters()` simply exposes them.

### D4: Pre-summarizer MAX_SUMMARIES = 1 — constant change only

Change the constant from `3` to `1` in `pre-summarizer.ts:18`. No logic changes needed — the `.slice(0, MAX_SUMMARIES)` at line 28 handles the limit.

**Why not parameterize it?** YAGNI. The value is stable (driven by the top-1/title-only UI decision), and a runtime config would need settings UI that's explicitly out of scope.

### D5: BubbleItem.summary — optional field vs empty string sentinel

Make `summary?: string` (optional) rather than `summary: string` with empty string for missing.

**Why optional?** The DOM conditional `if (item.summary)` is cleaner and more idiomatic than `if (item.summary !== '')`. It also communicates intent — "this item has no summary" vs "this item has an empty summary."

The `renderBubble()` function wraps the summary div creation in `if (item.summary)` — no div is created or appended when absent, preventing empty whitespace gaps.

### D6: ScoredCandidate.llmScore — keep at 0 for backward compatibility

Keep the `llmScore` field in `ScoredCandidate` interface, hardcode to `0`.

**Why not remove it?** The field is referenced in 7 files across the codebase (test fixtures, checkpoint data, filter logic). Removing it cascades changes far beyond the scoring module. Setting to `0` is backward-compatible and the field naturally attenuates in importance.

### D7: Scorer checkpoint versioning — SCORER_VERSION constant

Add `SCORER_VERSION = 2` constant. Include in checkpoint data on write. On `getCheckpoint()`, discard if version mismatch.

**Why not schema migration?** Overkill for a one-time formula change. Checkpoints are ephemeral (survive only between service worker restarts within a single scoring session). Discarding stale data and re-scoring is the simplest correct approach.

### D8: Scorer weights — 0.5 / 0.25 / 0.25 redistribution

With `batchLlmScore` (30% weight) removed, redistribute:
- Relevance: 0.3 → 0.5 (absorbs most of the LLM weight — relevance was the closest proxy)
- Recency: 0.2 → 0.25
- Engagement: 0.2 → 0.25

**Why not 0.4/0.3/0.3?** Relevance (cosine similarity to user embedding) is the highest-signal dimension. The LLM was primarily assessing relevance too, so its weight should flow there.

### D9: Link text quality filtering — 8 char minimum + generic anchor blocklist

Filter links before embedding:
- Skip `text.trim().length < 8`
- Skip known generic anchors: "Read more", "Click here", "→", "Next", "Previous"

**Why 8 characters?** Typical meaningful anchor text is 2+ words (≥8 chars). Single-word or symbolic anchors ("→", "×", "More") produce degenerate embeddings that score randomly against topic clusters.

**Why blocklist over ML classifier?** The set of generic anchors is small and stable. An ML approach would add complexity and a new model dependency for negligible gain.

### D10: Wiring changes in index.ts — replace LLM block, restructure initialize()

Two changes in `index.ts`:

1. **mount() lines 230-277**: Replace the entire LLM prediction block (system prompt + JSON parse + validation) with:
   - `topicExtractor.extractTopicClusters()` → page cluster embeddings
   - `sendMessage('embedTexts', { texts })` → link text embeddings
   - `denseCosineSimilarity` comparisons → page similarity scores
   - `sendMessage('getTopicPreferences')` → preference profile (already done)
   - Combine via Predictor deps

2. **initialize() lines 175-187**: Remove `summaryMap.has()` filter:
   - Build items from all predictions
   - Top-1 gets `summary: summaryMap.get(p.url)?.summary`
   - Items 2-3 get `summary: undefined`
   - Remove the early return on `summaries.length === 0`

## Risks / Trade-offs

**[Embedding quality for short link text] → Mitigated by 8-char minimum filter.**
Even with filtering, some anchor text may produce mediocre embeddings. However, the 0.4 preference weight provides a fallback signal. Worst case: scoring quality equals preference-only, which is still better than hallucinated LLM scores.

**[Cosine similarity range mismatch with MIN_CONFIDENCE threshold] → Addressed in scoring formula.**
Dense cosine similarity typically ranges 0.1–0.7 (not the full [-1, 1] that LLMs produced). The 0.6/0.4 weighted formula should produce scores compatible with the existing MIN_CONFIDENCE=0.3 threshold. If calibration issues emerge, the threshold is a single constant to adjust.

**[Checkpoint invalidation loses in-progress scoring work] → Acceptable for one-time migration.**
When `SCORER_VERSION` changes, any in-progress scoring checkpoints are discarded. This only happens once during deployment and only affects recommendation engine scoring sessions that span the upgrade. Re-scoring from scratch takes <5 seconds for typical candidate pools.

**[7-file llmScore reference cascade] → Mitigated by keeping field at 0.**
Setting `llmScore: 0` everywhere avoids interface-breaking changes. Future cleanup can remove the field in a separate change when all consumers have been audited.
