## 1. Confidence Range [-1, 1] Fix

- [x] 1.1 RED: Add failing tests for negative confidence in `describe('Predictor')` — confidence -0.5 preserved, -2.0 clamped to -1.0, 1.5 clamped to 1.0, mixed [-0.3, 0.9, 0.4] sorted correctly
- [x] 1.2 RED: Update pre-summarizer test `'only summarizes predictions with confidence > 0.6'` to threshold 0.3, add tests for confidence 0.2 filtered out and negative confidence filtered out
- [x] 1.3 GREEN: Change `predictor.ts:40` from `Math.max(0, Math.min(1, ...))` to `Math.max(-1, Math.min(1, ...))`, change `pre-summarizer.ts:17` MIN_CONFIDENCE from 0.6 to 0.3, update LLM system prompt in `index.ts` to describe [-1, 1] range
- [x] 1.4 Verify: `bun test src/features/predictive-preload/predictive-preload.test.ts` — all pass
- [x] 1.5 Commit: `fix(predictive-preload): change confidence range from [0,1] to [-1,1] and lower MIN_CONFIDENCE to 0.3`

## 2. Multi-Prediction Bubble State & Controller

- [x] 2.1 RED: Update `describe('UpNextBubbleController')` tests — BubbleState.items as BubbleItem[], show() accepts BubbleItem[], navigate(url) and dismiss(url) with per-item semantics, dismiss last item hides bubble, show after dismissed stays hidden until reset()
- [x] 2.2 GREEN: Update `up-next-bubble.ts` interfaces (BubbleItem, BubbleState with items[], UpNextBubbleController with url-parameterized navigate/dismiss) and implement controller logic
- [x] 2.3 Verify: `bun test src/features/predictive-preload/predictive-preload.test.ts --filter "UpNextBubbleController"` — all pass
- [x] 2.4 Commit: `feat(predictive-preload): update bubble controller to support multiple predictions with per-item controls`

## 3. Stacked List DOM Rendering + URL-Based Matching

- [x] 3.1 RED: Update wiring tests — bubble contains multiple `[data-role="up-next-item"]` elements with per-item title/summary/open/dismiss, URL-based matching test (fetch fail for prediction A shows only B), per-item open/dismiss button click tests, single prediction renders correctly
- [x] 3.2 GREEN: Update `createBubbleElement()` in index.ts — stacked list container with `[data-role="up-next-items"]`, per-item DOM with data-role attributes and inline styles
- [x] 3.3 GREEN: Update `renderBubble()` in index.ts — iterate state.items, create/update DOM per item, hide when empty
- [x] 3.4 GREEN: Update `initialize()` in index.ts — build URL map from summaries, filter predictions to those with matching summaries, call controller.show(items)
- [x] 3.5 GREEN: Update onNavigate callback to accept URL parameter, update onDismiss callback to re-render after item removal
- [x] 3.6 Verify: `bun test src/features/predictive-preload/predictive-preload.test.ts` — all pass
- [x] 3.7 Commit: `feat(predictive-preload): render stacked multi-prediction bubble with per-item controls and URL-based matching`

## 4. Wiring Test Restructure & Final Verification

- [x] 4.1 Replace hardcoded `mock.calls[N]` index access in wiring tests with semantic lookups — find calls by message type and payload content
- [x] 4.2 Update `toHaveBeenCalledTimes` assertions to account for multi-prediction call counts
- [x] 4.3 Verify existing test behaviors preserved: preferences included in prompt, graceful degradation, unmount resets refs, fetchPageViaTab used for pre-summarization
- [x] 4.4 Verify: `bun test src/features/predictive-preload/` — all pass (includes page-topic-extractor tests)
- [x] 4.5 Verify: `grep -n "mock.calls\[" predictive-preload.test.ts` returns zero matches
- [x] 4.6 Commit: `refactor(predictive-preload): restructure wiring tests to use semantic assertions instead of call indices`
