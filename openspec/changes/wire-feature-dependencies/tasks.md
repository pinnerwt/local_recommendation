## 1. Predictive Preload — Wire mount() to Predictor + PreSummarizer

- [x] 1.1 Write tests in `src/features/predictive-preload/predictive-preload.test.ts` for the wired mount: verify `Predictor` is instantiated with `llmPredict` that calls `sendMessage('requestCompletion', ...)`, verify `PreSummarizer` is instantiated with `llmSummarize`, verify `controller.show()` is called after pipeline completes, verify errors are swallowed silently
- [x] 1.2 Add page context extraction helpers to `src/features/predictive-preload/index.ts`: `extractOutgoingLinks()` to collect `<a>` hrefs from the page, `extractPageTopics()` to tokenize body text (reuse content-filter's pattern)
- [x] 1.3 Expand `mount()` in `src/features/predictive-preload/index.ts`: instantiate `Predictor` with `llmPredict` wired to `sendMessage('requestCompletion', { messages, featureId: 'predictive-preload' })` and `getHistory` returning empty array; instantiate `PreSummarizer` with `llmSummarize` wired to `sendMessage('requestCompletion', ...)`, `fetchAndExtract` delegating to LLM via URL+title prompt, and `cacheGet`/`cachePut` using an in-memory `Map`
- [x] 1.4 Add async `initialize()` function that runs `predict()` → `preSummarize()` → `controller.show()` pipeline, call it from `mount()` via `void initialize()`
- [x] 1.5 Update `unmount()` to clean up predictor/summarizer references and clear the summary cache
- [x] 1.6 Run `bun test` and verify all predictive-preload tests pass

## 2. Web Summaries — Wire mount() to Summarizer + LiveThread

- [x] 2.1 Write tests in `src/features/web-summaries/web-summaries.test.ts` for the wired mount: verify `summarizeQuery()` is called with correct deps when "View Summary" is clicked, verify `fetchResults` extracts links from search engine DOM, verify `LiveThread` state transitions (loading → result or error)
- [x] 2.2 Add search result DOM extraction function to `src/features/web-summaries/index.ts`: parse Google (`a h3` parent links), Bing (`.b_algo a`), DuckDuckGo (`.result__a`) result URLs and titles from the page DOM
- [x] 2.3 Expand `mount()` to wire `SummarizerDeps`: `fetchResults` using the DOM extraction function, `extractContent` delegating to LLM via `sendMessage('requestCompletion', ...)` with URL+title, `llmSummarize` wired to `sendMessage('requestCompletion', { messages, featureId: 'web-summaries' })`
- [x] 2.4 Wire the "View Summary" button click handler to call `summarizeQuery(query, deps)`, feed results into `LiveThread` via `appendBullet()` or `setResult()`, handle errors via `thread.setError()`
- [x] 2.5 Run `bun test` and verify all web-summaries tests pass

## 3. Auto-Interactions — Wire mount() to ToneProfiler + ReplyGenerator + Click Handlers

- [x] 3.1 Write tests in `src/features/auto-interactions/auto-interactions.test.ts` for the wired mount: verify click handler calls `ToneProfiler.refresh()` then `ReplyGenerator.generate()`, verify thread context extraction from mock GitHub/LinkedIn DOM, verify generated reply is inserted into input element, verify failure produces no insertion
- [x] 3.2 Add `extractThreadContext(platform: string)` function to `src/features/auto-interactions/index.ts`: GitHub extracts from `.timeline-comment .comment-body`, LinkedIn extracts from `.feed-shared-update-v2__description`, returns concatenated text or empty string on failure
- [x] 3.3 Add `findCommentInput(platform: string, selector: string)` function to locate the actual input element in the host page DOM
- [x] 3.4 Expand `mount()` to instantiate `ToneProfiler` with `llmAnalyzeTone` wired to `sendMessage('requestCompletion', ...)`, `loadProfile`/`saveProfile` using `sendMessage` to background storage; instantiate `ReplyGenerator` with `llmGenerateReply` wired to `sendMessage('requestCompletion', ...)`
- [x] 3.5 Attach click handlers to each injected button: on click, extract thread context, refresh tone profile, generate reply, insert into comment input element
- [x] 3.6 Run `bun test` and verify all auto-interactions tests pass

## 4. Intent Labeling — Add User Goal Context to Scoring Prompt

- [x] 4.1 Write tests in `src/features/intent-labeling/intent-labeling.test.ts` verifying the `batchScore` system prompt includes page topics and instructs the LLM to score against those topics
- [x] 4.2 Add `extractTopicsFromText()` helper to `src/features/intent-labeling/index.ts` (same pattern as content-filter: tokenize, frequency sort, top 8)
- [x] 4.3 Update `batchScore()` function to extract page topics on first call, inject them into the system prompt: `"Score each link's relevance to the user's current research interests: ${topics.join(', ')}. Return JSON array [{url, score (0-1), reason}]."`
- [x] 4.4 Run `bun test` and verify all intent-labeling tests pass (including mount tests)

## 5. Settings Page — Wire Extraction Plans Section to Real Storage

- [x] 5.1 Write tests in `src/entrypoints/options/options.test.ts` or `options-page.test.ts` verifying `createSectionDeps('extraction-plans', send)` returns deps that call `send('getWhitelistedDomains')` and `send('getExtractionPlan', { domain })` for loading, and `send('generateExtractionPlan', ...)` for saving
- [x] 5.2 Update `section-config.ts` case `'extraction-plans'` to wire `loadPlans` to iterate whitelisted domains and fetch each plan via `send('getExtractionPlan', { domain })`, wire `savePlan` to call `send('generateExtractionPlan', { domain, html })`, wire `deletePlan` to clear the plan from cache
- [x] 5.3 Run `bun test` and verify all options page tests pass

## 6. Extension Core — Wire applyBreathingLight in Background

- [x] 6.1 Write tests in `src/entrypoints/background/background.test.ts` verifying the `applyBreathingLight` callback calls `chrome.tabs.query` and `chrome.tabs.sendMessage` with `{ type: 'enableBreathingLight' }`
- [x] 6.2 Update `applyBreathingLight` in `src/entrypoints/background/index.ts` from `async () => {}` to query tabs by URL and send `enableBreathingLight` message
- [x] 6.3 Add `chrome.runtime.onMessage` listener in `src/entrypoints/content/index.tsx` that listens for `{ type: 'enableBreathingLight' }` and instantiates `BreathingLight` with the configured color from `sendMessage('getSettings')`
- [x] 6.4 Write test for the content script breathing light listener
- [x] 6.5 Run `bun test` and verify all background and content tests pass

## 7. Final Verification

- [x] 7.1 Run full test suite `bun test` — all 460+ tests must pass with zero failures
- [x] 7.2 Run `wxt build` — verify the extension builds without errors
- [x] 7.3 Verify no TypeScript errors via LSP diagnostics on all modified files
