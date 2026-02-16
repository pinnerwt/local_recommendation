## Why

Topic preference scoring uses unbounded additive +1/-1 weights with zero decay — scores grow without limit and can't detect when a user's interests shift direction. Simultaneously, page topic extraction uses crude word-frequency on `document.body.textContent` (including nav, footer, ads) with no stopwords or semantic understanding. Both degrade prediction quality as usage grows.

## What Changes

- **Replace additive scoring with EMA-based direction-aware asymmetric decay** in TopicPreferenceStore: opposing signals use fast alpha (0.13) for quick habit-change detection in either direction, reinforcing signals use slow alpha (0.048) for stability. Weights converge to bounded [-1, 1] range.
- **Replace additive merge with EMA merge** in TopicPreferenceStore's deduplication: semantically equivalent topics merge via `alpha * newWeight + (1-alpha) * existingWeight` instead of `existing + new`.
- **Add CUSUM change-point detector utility**: generic module that tracks cumulative sum statistics to detect sustained shifts in signal direction. When triggered, temporarily boosts EMA alpha for faster adaptation.
- **Wire CUSUM into preference batch processor** with persistent state in `chrome.storage.local` to survive MV3 service worker restarts.
- **Replace word-frequency page topic extraction** with a standalone module that uses ExtractionPlan's `contentSelector`/`stripSelectors` for content filtering, stopword-aware tokenization with bigram support, and local MiniLM embedding clustering — zero remote LLM calls.
- **Remove the "No time-based decay" requirement** from topic-preferences: EMA decay is now the primary scoring mechanism (implicit sequential decay, not calendar-based).

## Capabilities

### New Capabilities
- `cusum-change-detection`: Generic CUSUM (Cumulative Sum) change-point detection utility for identifying sustained directional shifts in sequential signals. Provides state serialization for persistence across service worker restarts.

### Modified Capabilities
- `topic-preferences`: Replace additive weight accumulation with EMA-based direction-aware asymmetric decay. Replace additive deduplication merge with EMA merge. Remove "No time-based decay" requirement — decay is now implicit in sequential EMA updates.
- `predictive-preload`: Replace inline word-frequency page topic extraction with standalone embedding-based topic extractor. Uses ExtractionPlan content filtering, stopword-aware tokenization, bigram support, and local MiniLM cosine clustering. Wire CUSUM into batch processor for alpha-boost on detected interest shifts.

## Impact

- **Code**: `topic-preference-store.ts` (scoring formula), `preference-batch-processor.ts` (CUSUM wiring), `predictive-preload/index.ts` (topic extraction), `handlers.ts` (CUSUM persistence deps). New files: `cusum-detector.ts`, `page-topic-extractor.ts`.
- **Data**: Weight values shift from unbounded to [-1, 1] range. Existing IndexedDB records remain compatible — no schema change, just different weight magnitudes going forward.
- **APIs**: `PreferenceBatchDeps` interface gains `getCusumState`/`persistCusumState` methods. `getPreferenceProfile()` return type unchanged (`Record<string, number>`).
- **Dependencies**: No new external dependencies. Reuses already-loaded local MiniLM model for topic embedding.
- **No UI changes**: All changes are internal scoring/extraction improvements.
