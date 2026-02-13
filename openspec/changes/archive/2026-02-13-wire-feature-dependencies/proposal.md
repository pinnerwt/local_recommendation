## Why

Three core features (Predictive Preload, Web Summaries, Auto-Interactions) have all their logic classes fully built and unit-tested with dependency injection, but their feature module `mount()` functions never instantiate these classes with real dependencies — so the features register correctly but are completely non-functional at runtime. Additionally, the Intent Labeling feature scores links generically instead of against the user's active project goals as specified, the Extraction Plans settings section is stubbed with no-op callbacks, and the Temporal Routines `applyBreathingLight` callback is a no-op preventing extension-opened tabs from showing the breathing light effect.

## What Changes

- **Wire Predictive Preload mount()**: Instantiate `Predictor` and `PreSummarizer` with real LLM client (via `sendMessage('requestCompletion', ...)`), content extraction (via extraction infra), and caching (via state-store). Call `predictor.predict()` on page load, `preSummarizer.preSummarize()` on results, and `controller.show()` to display the bubble.
- **Wire Web Summaries mount()**: Connect `Summarizer` to the LLM via `sendMessage('requestCompletion', ...)`, implement `fetchResults` to extract search result URLs from the page DOM, and wire `extractContent` to the extraction infrastructure. Trigger summarization when `QueryDetector` detects a search.
- **Wire Auto-Interactions mount()**: Connect `ToneProfiler` and `ReplyGenerator` to the LLM, wire tone profile persistence to storage, implement click handlers on injected "Draft Reply" buttons, extract thread context from GitHub/LinkedIn DOM, and insert generated replies into comment input fields.
- **Add project goal context to Intent Labeling scoring**: Pass user embedding topics or an explicit goal string into the LLM scoring prompt so badge colors reflect relevance to the user's current research context, not generic relevance.
- **Wire Extraction Plans section-config**: Replace the stubbed `loadPlans`/`savePlan`/`deletePlan` in `section-config.ts` with real calls to `getExtractionPlan`/`setCachedExtractionPlan` via messaging, so the settings page displays and edits actual cached plans.
- **Wire applyBreathingLight in temporal routines**: Replace the no-op `applyBreathingLight` callback in `background/index.ts` with real logic that sends a message to the content script to enable the `BreathingLight` class on extension-opened tabs.

## Capabilities

### New Capabilities

_(none — all capabilities already exist; this change wires existing implementations together)_

### Modified Capabilities

- `predictive-preload`: Mount function needs to instantiate Predictor + PreSummarizer with real deps and trigger the prediction→summarization→display pipeline on page load.
- `web-summaries`: Mount function needs to wire Summarizer to real LLM, implement search result fetching from DOM, and connect content extraction.
- `auto-interactions`: Mount function needs to wire ToneProfiler + ReplyGenerator to real LLM, add button click handlers, implement thread context extraction, and wire tone profile storage.
- `intent-labeling`: Scoring prompt needs user goal/embedding context so badges reflect project-specific relevance rather than generic relevance.
- `settings-page`: Extraction plans section needs real storage wiring instead of stub callbacks.
- `extension-core`: Temporal routines' `applyBreathingLight` callback in background needs real implementation.

## Impact

- **Files modified (Feature mounts)**:
  - `src/features/predictive-preload/index.ts` — expand `mount()` to wire Predictor, PreSummarizer, and trigger pipeline
  - `src/features/web-summaries/index.ts` — expand `mount()` to wire Summarizer with LLM, fetching, extraction
  - `src/features/auto-interactions/index.ts` — expand `mount()` to wire ToneProfiler, ReplyGenerator, click handlers, thread context
  - `src/features/intent-labeling/index.ts` or `scoring.ts` — add user goal context to LLM prompt
- **Files modified (Infrastructure wiring)**:
  - `src/entrypoints/options/section-config.ts` — replace extraction-plans stub with real storage calls
  - `src/entrypoints/background/index.ts` — replace `applyBreathingLight` no-op with real messaging
- **Test files added/modified** (co-located `*.test.ts`):
  - Mount-level integration tests for features 1-3 verifying the wiring calls the correct deps
  - Updated scoring tests for intent-labeling with goal context
  - Updated section-config tests for extraction plans
- **No new dependencies**: All required infrastructure (LLM client, messaging, storage, extraction, breathing light) already exists
- **No breaking changes**: All modifications are additive wiring inside existing mount functions
