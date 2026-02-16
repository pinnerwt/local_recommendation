## Context

The predictive-preload feature predicts pages users will visit next, pre-summarizes them, and shows a single-prediction "Up Next" bubble. Two issues exist:

1. **Confidence range mismatch**: The topic preference store (`topic-preference-store.ts`) uses [-1, 1] weights with opposing-sign fast-shift, but `predictor.ts:40` clamps to [0, 1] via `Math.max(0, Math.min(1, ...))`. Negative preference weights never influence predictions.
2. **Single-prediction display**: The pipeline generates and summarizes up to 3 predictions but `index.ts:164-170` only uses `predictions[0]` + `summaries[0]`.

A latent bug also exists: the pre-summarizer can skip entries on fetch failure, so `predictions[1]` may not correspond to `summaries[1]`. Index-based pairing is unsafe.

All changes are scoped to `src/features/predictive-preload/` — 4 source files and 1 test file.

## Goals / Non-Goals

**Goals:**

- Confidence values from [-1, 1] propagate through the predictor without being clamped to [0, 1]
- LLM system prompt explicitly describes the [-1, 1] range so the model returns appropriate values
- Pre-summarizer threshold lowered to 0.3 so more predictions qualify for summarization
- Bubble UI renders 1-3 predictions as a stacked list with per-item Open and Dismiss controls
- Predictions paired with summaries by URL, not array index
- Per-item dismiss sends bounce signal only for that prediction; per-item navigate sends engagement for that prediction
- Wiring tests restructured from hardcoded call indices to semantic assertions

**Non-Goals:**

- No changes to `topic-preference-store.ts` — it already works correctly on [-1, 1]
- No changes to `page-topic-extractor.ts` — not in scope
- No new files — all changes fit in existing files
- No animation, transitions, scroll behavior, or confidence badges in the UI
- No refactoring bubble controller from factory function to class
- No Shadow DOM or Web Components
- No changes to `MAX_PREDICTIONS`, `MAX_SUMMARIES`, or sort order logic

## Decisions

### 1. Confidence range: [-1, 1] clamping

**Decision**: Change `Math.max(0, Math.min(1, ...))` to `Math.max(-1, Math.min(1, ...))` in `predictor.ts:40`.

**Rationale**: The topic preference store already operates on [-1, 1]. The sort logic `(a, b) => b.confidence - a.confidence` handles negative values correctly. The dedup logic (keep higher confidence) also works — a confidence of 0.5 is correctly "higher" than -0.3. This is a one-line fix with no downstream complications.

**Alternative considered**: Post-hoc boosting based on preference weights. Rejected — the LLM should incorporate preferences directly via the prompt, not have scores artificially adjusted afterward.

### 2. LLM prompt update for [-1, 1] semantics

**Decision**: Update the system prompt to explicitly state `confidence is a relevance score from -1 (user dislikes this topic) to 1 (highly relevant)`.

**Rationale**: Without explicit range instruction, LLMs default to [0, 1] interpretation. The prompt must tell the model about negative confidence semantics.

### 3. MIN_CONFIDENCE = 0.3

**Decision**: Lower `MIN_CONFIDENCE` from 0.6 to 0.3 in `pre-summarizer.ts`.

**Rationale**: With [-1, 1] range, the threshold needs to be lower to allow moderately confident predictions through to summarization. 0.3 filters out negative and very low confidence while still allowing predictions the model considers somewhat relevant.

### 4. Multi-prediction bubble: stacked list with BubbleItem[]

**Decision**: Replace `BubbleState.prediction: Prediction | null` / `summary: string | null` with `items: BubbleItem[]` where `BubbleItem = { prediction: Prediction; summary: string }`.

**Rationale**: The stacked list approach (vs. swipeable carousel) shows all predictions at once, letting users scan and choose. The `BubbleItem` type pairs each prediction with its summary, making the relationship explicit. The controller stays a factory function returning methods over closure state — no class conversion.

**Controller API changes**:
- `show(items: BubbleItem[])` replaces `show(prediction, summary)`
- `navigate(url: string)` replaces `navigate()` — needs URL to identify which item
- `dismiss(url: string)` replaces `dismiss()` — removes specific item, sends bounce for that prediction only. When last item dismissed, sets `dismissed: true` and hides bubble.
- `BubbleDeps.onNavigate` and `onDismiss` signatures remain compatible (already accept url/prediction)

### 5. URL-based prediction-summary matching

**Decision**: After getting predictions and summaries, build `Map<string, PreSummary>` from summaries keyed by URL. Filter predictions to only those with matching summaries.

**Rationale**: The pre-summarizer can skip entries on fetch failure. Index-based pairing (`predictions[1]` ↔ `summaries[1]`) silently pairs wrong titles with wrong summaries. URL-based matching is correct by construction.

**Implementation**: In `index.ts initialize()`:
```
const summaryMap = new Map(summaries.map(s => [s.url, s]));
const items = predictions
  .filter(p => summaryMap.has(p.url))
  .map(p => ({ prediction: p, summary: summaryMap.get(p.url)!.summary }));
```

### 6. Stacked list DOM rendering

**Decision**: Replace the single title/summary/actions structure in `createBubbleElement()` with a container holding an items list. Each item has `[data-role="up-next-item"]` with title, summary, open button, and dismiss button. `renderBubble()` iterates `state.items` to create/update DOM.

**Rationale**: Keeps the existing `document.createElement` pattern and inline styling. No Shadow DOM or component frameworks. Each item is independently actionable. Data attributes follow the existing `data-role` convention.

**Alternative considered**: Re-rendering entire bubble on each state change. Accepted — with max 3 items, full re-render of the items container is simpler than DOM diffing and has negligible performance cost.

### 7. Wiring test restructure: semantic assertions

**Decision**: Replace `sendMessageStub.mock.calls[N]` index-based access with semantic lookups — find calls by message type and payload content.

**Rationale**: Multi-prediction increases call count (2-3 summarize calls instead of 1). Hardcoded indices break. Semantic assertions (find the call whose first arg is `'requestCompletion'` and whose payload contains `"prediction"`) are resilient to ordering changes.

## Risks / Trade-offs

**[Risk: LLM ignores [-1, 1] range]** → Mitigation: The prompt explicitly describes the range. The clamping logic enforces bounds regardless of what the LLM returns. If the LLM only returns [0, 1] values, the feature works identically to before — no regression.

**[Risk: More predictions shown = visual clutter]** → Mitigation: Max 3 items. Each item is compact (title + 2-3 sentence summary + 2 buttons). No scroll needed for 3 items at 320px width. The bubble already has fixed positioning at bottom-right.

**[Risk: Pre-summarizer sequential fetch latency with 3 items]** → Mitigation: Not changing the sequential pattern (non-goal). With MIN_CONFIDENCE at 0.3, more predictions qualify, but MAX_SUMMARIES=3 caps the work. The existing cache reduces repeat fetches.

**[Trade-off: Full items container re-render vs. incremental DOM updates]** → Accepted full re-render for simplicity. 3 DOM elements is trivial.
