## Why

The topic preference store operates on [-1, 1] weights with a fast opposing-sign shift mechanism, but the predictor clamps confidence to [0, 1], making the entire negative weight system useless for predictions. Additionally, the pipeline generates and pre-summarizes up to 3 predictions but only displays the top-1 in the bubble UI, wasting the extra work.

## What Changes

- **Confidence range**: Predictor confidence clamping changes from [0, 1] to [-1, 1] so negative preference weights propagate through predictions
- **LLM prompt**: System prompt updated to explicitly describe the [-1, 1] confidence range semantics
- **Summary threshold**: Pre-summarizer MIN_CONFIDENCE lowered from 0.6 to 0.3
- **Multi-prediction bubble**: Up Next bubble upgraded from single prediction to stacked list of 1-3 predictions with per-item controls
- **URL-based matching**: Predictions matched to summaries by URL instead of array index, fixing a latent bug where fetch failures cause misalignment
- **Per-item engagement signals**: Navigate and dismiss actions scoped to individual predictions instead of the whole bubble

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `predictive-preload`: Confidence range changes from [0, 1] to [-1, 1]; bubble UI changes from single prediction to multi-prediction stacked list with per-item navigate/dismiss; prediction-summary pairing changes from index-based to URL-based; MIN_CONFIDENCE threshold changes from 0.6 to 0.3

## Impact

- **Files**: `predictor.ts`, `pre-summarizer.ts`, `up-next-bubble.ts`, `index.ts`, `predictive-preload.test.ts` — all within `src/features/predictive-preload/`
- **No external impact**: No changes to `topic-preference-store.ts`, `page-topic-extractor.ts`, or any files outside the predictive-preload feature directory
- **No new dependencies**: All changes fit within existing files and patterns
- **Test impact**: Existing wiring tests use hardcoded `mock.calls[N]` indices that will break with multi-prediction call count changes — must be restructured to semantic assertions
