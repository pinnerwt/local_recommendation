## 1. CUSUM Change-Point Detector

- [x] 1.1 Implement `createCUSUMDetector({ threshold, drift })` factory returning a `CUSUMDetector` with `gPlus=0`, `gMinus=0`
- [x] 1.2 Implement two-sided CUSUM formula: `gPlus = max(gPlus + value - drift, 0)`, `gMinus = max(gMinus - value - drift, 0)`, detect when either exceeds threshold
- [x] 1.3 Implement auto-reset: both `gPlus` and `gMinus` reset to 0 after detection
- [x] 1.4 Implement state serialization: `getState()` returns `{ gPlus, gMinus }`, `loadState(state)` restores exact internal state
- [x] 1.5 Implement `reset()` to clear cumulative sums to 0
- [x] 1.6 Write tests: neutral input (20 zeros), alternating noise (+1/-1 x20), sustained positive burst detection, sustained negative burst detection, auto-reset after detection, state round-trip serialization, configurable threshold sensitivity

## 2. Topic Preference Store EMA Scoring

- [x] 2.1 Replace additive weight accumulation in `adjustWeight()` with direction-aware asymmetric EMA: ALPHA_CHANGE (0.13) for opposing signals, ALPHA_REINFORCE (0.048) for reinforcing signals
- [x] 2.2 Replace additive dedup merge in `insert()` with EMA merge: `alpha * newWeight + (1-alpha) * existingWeight`, using ALPHA_CHANGE when opposing and ALPHA_REINFORCE when reinforcing
- [x] 2.3 Export `denseCosineSimilarity()` for reuse by page topic extractor
- [x] 2.4 Write tests: EMA convergence toward signal value, positive-to-negative shift crosses zero within 8 opposing signals, negative-to-positive shift crosses zero within ~5 opposing signals, reinforcement smoothness (< 0.1 per step), weight bounded to ~[-1, 1] after 100 signals, EMA dedup merge for opposing and reinforcing cases

## 3. Page Topic Extractor

- [x] 3.1 Create `page-topic-extractor.ts` with `createPageTopicExtractor(deps)` factory accepting `getTextContent`, `getContentSelector`, `getStripSelectors` deps
- [x] 3.2 Implement content filtering: scope text extraction to `contentSelector`, exclude elements matched by `stripSelectors`, fallback to full `document.body.textContent` when no ExtractionPlan
- [x] 3.3 Implement stopword-aware tokenization: filter STOPWORDS set (60+ common English words), enforce minimum token length >= 4 characters
- [x] 3.4 Implement bigram extraction alongside unigrams (e.g., "machine learning" from adjacent tokens)
- [x] 3.5 Implement cross-paragraph consensus scoring: boost terms appearing in 2+ paragraphs
- [x] 3.6 Implement input truncation to 5000 characters and output cap of 20 candidates sorted by score
- [x] 3.7 Handle empty/short input by returning empty array
- [x] 3.8 Create `createEmbeddingPageTopicExtractor(deps)` adding `embed` dep for MiniLM clustering
- [x] 3.9 Implement greedy cosine clustering at threshold 0.7: merge candidates into first cluster above threshold, pick representative by highest TF-IDF score, return top 5 by cluster size
- [x] 3.10 Skip embedding when fewer than 3 candidates — return candidates directly
- [x] 3.11 Implement graceful fallback: catch embedding errors, return empty array, no remote LLM calls
- [x] 3.12 Write tests: ExtractionPlan-filtered content, fallback without ExtractionPlan, stopword filtering, bigram generation, cross-paragraph consensus, input truncation, candidate cap, empty input, embedding clustering, dissimilar candidates stay separate, top-5 cluster output, embedding failure fallback, few-candidates skip embedding

## 4. CUSUM Wiring into Batch Processor

- [x] 4.1 Extend `PreferenceBatchDeps` interface with optional `getCusumState()` and `persistCusumState()` methods
- [x] 4.2 In `processEngagementBatch()`: load CUSUM state via `getCusumState()`, create detector, call `loadState()` if state exists, default to fresh detector if undefined
- [x] 4.3 Compute batch-level net signal direction (`positiveCount - negativeCount`, normalized) and feed to CUSUM `update()`
- [x] 4.4 When CUSUM triggers: apply 2x alpha boost for remaining events in current batch only (does not persist beyond batch)
- [x] 4.5 After batch completes: persist CUSUM state via `persistCusumState()` with current `getState()` values
- [x] 4.6 Write tests: mixed signals do not trigger, sustained burst triggers 2x boost, CUSUM state persisted after batch, state loaded on startup, cold start with no state creates fresh detector

## 5. Handler Wiring and Integration

- [x] 5.1 Wire `getCusumState` / `persistCusumState` implementations in `handlers.ts` using `chrome.storage.local` with key `cusum_detector_state`
- [x] 5.2 Replace inline `extractPageTopics()` in `predictive-preload/index.ts` with `createEmbeddingPageTopicExtractor()`, injecting `getTextContent`, `getContentSelector`, `getStripSelectors`, and `embed` deps
- [x] 5.3 Import `denseCosineSimilarity` from `topic-preference-store.ts` in page topic extractor (no duplication)
- [x] 5.4 Verify `processEngagementBatch()` is exported and callable from scheduled/alarm context
- [x] 5.5 Verify no new external dependencies added — reuses already-loaded local MiniLM model
