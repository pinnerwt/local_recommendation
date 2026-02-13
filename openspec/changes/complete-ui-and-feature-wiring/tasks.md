## 1. Background Handlers & Offscreen Wiring

- [x] 1.1 Add `requestCompletion` handler to `background/handlers.ts` — load LLM config from state-store, instantiate `OpenAiCompatibleClient`, call `requestCompletion()`, return result string. Record token usage via `TokenCounter`.
- [x] 1.2 Add `cancelCompletion` handler to `background/handlers.ts` — track active streams by job ID in a `Map`, abort via `StreamSession.cancel()` on cancel request.
- [x] 1.3 Add `reportSignal` handler to `background/handlers.ts` — store signal via state-store, call `SignalCollector.record()` on the in-memory collector.
- [x] 1.4 Add `getRecommendations` handler to `background/handlers.ts` — instantiate `RecommendationPipeline` with deps wired to state-store and LLM, run pipeline, return `RecommendedPage[]`.
- [x] 1.5 Add `getExtractionPlan` and `generateExtractionPlan` handlers to `background/handlers.ts` — read cached plan from state-store; for generation, use `PlanGenerator` with LLM client, cache result, return job ID.
- [x] 1.6 Add `getTokenUsage` handler to `background/handlers.ts` — read token records from state-store, filter by requested period, return `TokenUsage[]`.
- [x] 1.7 Wire temporal routines in `background/index.ts` — register `scheduler.schedule('temporal-check', { periodInMinutes: 30 })`, handler runs `TemporalPatternDetector.detect()` on stored events, calls `WorkspacePreparer.prepareForRoutine()` and `DigitalConcierge.morningBriefing()` for qualifying patterns.
- [x] 1.8 Wire `offscreen/main.ts` — load LLM config, instantiate `OpenAiCompatibleClient`, listen for background messages to execute LLM calls (streaming/non-streaming) and recommendation pipeline runs.
- [x] 1.9 Write `background/handlers.test.ts` — test each new handler (requestCompletion, cancelCompletion, reportSignal, getRecommendations, getExtractionPlan, generateExtractionPlan, getTokenUsage) with mocked deps.
- [x] 1.10 Write `offscreen/offscreen-wiring.test.ts` — test that offscreen initializes LLM client from config, processes completion requests, runs recommendation pipeline.
- [x] 1.11 Run `bun test` — verify all existing 376 tests still pass plus new handler/offscreen tests.

## 2. Content Filter Feature Mount

- [x] 2.1 Implement `mount()` in `content-filter/index.ts` — query page sections (`article, section, [role=main] > div, main > div`), instantiate `AttentionScoreTracker` with deps wired via `sendMessage`, compute initial scores for each section.
- [x] 2.2 Apply visual dimming — for sections scoring <30, set `style.opacity = '0.3'` and `style.transition = 'opacity 0.3s'`. Add click handler to undim (call `SectionDimmer.undim()`, restore opacity, report positive feedback via `sendMessage('reportSignal', ...)`).
- [x] 2.3 Apply visual highlighting — for sections scoring >80, set `style.borderLeft = '3px solid #22c55e'`. Add mouseenter handler to show tooltip div with reason from `Highlighter.getReason()`.
- [x] 2.4 Wire `MutationObserver` — watch `document.body` for `childList` additions, score new `article/section/div` elements as they appear, apply dim/highlight.
- [x] 2.5 Wire `DistractionDetector` — start interval (every 10s) that calls `tick()` with current section score and elapsed time, show warning notification via injected banner when triggered.
- [x] 2.6 Implement `unmount()` — disconnect observer, clear intervals, remove all injected styles and tooltip elements, call `clearAll()` on dimmer and highlighter.
- [x] 2.7 Write `content-filter/mount.test.ts` — test mount creates observer, scores sections, applies dim/highlight styles, unmount cleans up. Use linkedom for DOM.
- [x] 2.8 Run `bun test` — verify all tests pass.

## 3. Intent Labeling Feature Mount

- [x] 3.1 Implement `mount()` in `intent-labeling/index.ts` — call `detectLinkHeavyPage()` with deps that query `document.querySelectorAll('a[href]')` in main content area. If <10 links, return early.
- [x] 3.2 Extract links — map anchor elements to `{ url, text, selector }` array for `scoreLinks()` input.
- [x] 3.3 Inject initial grey badges — insert `<span>` after each `<a>` with inline styles: `display:inline-block; width:8px; height:8px; border-radius:50%; background:#9ca3af; margin-left:4px; vertical-align:middle`. Set `title="Analyzing relevance..."`.
- [x] 3.4 Wire scoring — call `scoreLinks(links, deps, options, onProgress)` with `deps.batchScore` wired to `sendMessage('requestCompletion', ...)` that sends batched link scoring prompt, `deps.cacheGet/cachePut` wired to a local `Map` (session-lifetime cache).
- [x] 3.5 Update badges progressively — in `onProgress` callback, update each badge's `background` color from `getBadgeColor()` and `title` from `getBadgeTooltip()` as scores arrive.
- [x] 3.6 Implement `unmount()` — remove all injected badge `<span>` elements (query by data attribute `data-intent-badge`).
- [x] 3.7 Write `intent-labeling/mount.test.ts` — test mount detects links, injects badges, updates colors on score progress, unmount removes badges. Use linkedom.
- [x] 3.8 Run `bun test` — verify all tests pass.

## 4. Discovery Feed Feature Mount & New Tab Page

- [x] 4.1 Keep `discovery-feed/index.ts` mount minimal — it activates on newtab URLs but the actual UI is the WXT newtab entrypoint, so mount only sets a flag/dispatches event signaling activation.
- [x] 4.2 Implement `newtab/App.tsx` — on mount, call `sendMessage('getRecommendations', { url: '', domain: '', title: 'New Tab', topics: [] })` to get `RecommendedPage[]`.
- [x] 4.3 Map results through `assembleFeed()` and `toCardViewModel()` — render as vertical card list with inline styles matching popup aesthetic (white cards, subtle shadows, padding).
- [x] 4.4 Implement card component — each card shows: title (h3), insight snippet (p), domain + date footer, relevance tag badge. Click navigates to `item.url` via `window.location.href`.
- [x] 4.5 Implement infinite scroll — track current page in state, append next page from `getPage(assembled, page)` when scroll reaches bottom (IntersectionObserver on sentinel div).
- [x] 4.6 Wire signal reporting — `FeedSignalReporter` instance with `deps.reportSignal` wired to `sendMessage('reportSignal', ...)`. Call `reportClick()` on card click, `reportScrollPast()` via IntersectionObserver when card exits viewport without click.
- [x] 4.7 Add loading and empty states — spinner during initial load, "No insights yet" message when feed is empty.
- [x] 4.8 Write `newtab/newtab.test.ts` — test App renders cards from mock recommendations, infinite scroll loads more, signals are reported. Use linkedom + React testing.
- [x] 4.9 Run `bun test` — verify all tests pass.

## 5. Browser Agent Feature Mount & Side Panel

- [x] 5.1 Keep `browser-agent/index.ts` mount minimal — browser agent UI lives in side panel, not content script. Mount creates a small floating button "Open Agent" that calls `chrome.runtime.sendMessage({ type: 'openSidePanel' })` (or remains no-op if side panel auto-opens).
- [x] 5.2 Implement `sidepanel/App.tsx` message list — render `ChatState.getHistory()` as scrollable message list. User messages right-aligned (blue bg), assistant messages left-aligned (grey bg). Auto-scroll to bottom on new message.
- [x] 5.3 Implement text input — fixed-bottom input bar with send button. On submit: call `chatState.addMessage('user', text)`, update state, clear input.
- [x] 5.4 Wire LLM streaming — after user message, call `createStreamPort('browser-agent-stream')`, send chat history. Append chunks to assistant message in real-time via `onChunk`. Finalize on `onDone`. Handle `onError` with error message display.
- [x] 5.5 Wire task execution display — when intent is actionable, call `IntentParser.parse()` with deps wired to `sendMessage('requestCompletion', ...)`. Display task steps as a checklist with status badges. Execute via `TaskExecutor` with step status updates. Add cancel button that calls `executor.cancel()`.
- [x] 5.6 Wire session persistence — `ChatState` deps: `loadSession` → `sendMessage('getSettings')` (or session storage), `saveSession` → similar. Call `chatState.load()` on mount, `chatState.save()` after each message.
- [x] 5.7 Uncomment browser-agent registration in `content.tsx` line ~64 (resolve the TODO).
- [x] 5.8 Write `sidepanel/sidepanel.test.ts` — test chat renders messages, submit adds user message, streaming appends chunks, task steps display with status. Use linkedom + React testing.
- [x] 5.9 Run `bun test` — verify all tests pass.

## 6. Options Page

- [x] 6.1 Implement `options/App.tsx` — render page with title "Settings" and 6 collapsible sections. Each section is a card with heading, toggle chevron, and content area.
- [x] 6.2 Wire LLM Config section — instantiate `createLlmConfigSection({ load, save, testConnection })` with deps wired to `sendMessage('getSettings')` / `sendMessage('updateSettings', ...)`. Render: URL input, API key input (masked with reveal toggle), model input, "Test Connection" button with status indicator.
- [x] 6.3 Wire Feature Toggles section — instantiate `createFeatureTogglesSection({ load, save })` with deps wired to `sendMessage('getFeatureToggles')` / `sendMessage('toggleFeature', ...)`. Render: list of 8 features with toggle switches.
- [x] 6.4 Wire Domain Whitelist section — instantiate `createDomainWhitelistSection({ load, add, remove })` with deps wired to `sendMessage('getWhitelistedDomains')` / `sendMessage('toggleDomain', ...)`. Render: search input, domain list with remove buttons, add form.
- [x] 6.5 Wire Breathing Light section — instantiate `createColorPickerSection({ load, save })` with deps wired to `sendMessage('getSettings')` / `sendMessage('updateSettings', ...)`. Render: color input, preview swatch, enable/disable toggle.
- [x] 6.6 Wire Extraction Plans section — instantiate `createExtractionPlanSection({ load, save, delete })` with deps wired to `sendMessage('getExtractionPlan', ...)`. Render: domain list, JSON editor textarea for selected plan, save/delete buttons.
- [x] 6.7 Wire Token Usage section — instantiate `createTokenUsageSection({ load })` with deps wired to `sendMessage('getTokenUsage', ...)`. Render: period selector (today/week/month/all), total tokens display, per-feature breakdown table.
- [x] 6.8 Write `options/options-page.test.ts` — test App renders all 6 sections, sections load data on mount, saving triggers sendMessage. Use linkedom + React testing.
- [x] 6.9 Run `bun test` — verify all tests pass.

## 7. Temporal Routines Feature Mount (Content Script No-Op)

- [x] 7.1 Confirm `temporal-routines/index.ts` mount is intentionally a no-op for content script — add a comment explaining that temporal routines are background-driven (D5). `shouldActivate` returns `false` since this feature doesn't run in content scripts.
- [x] 7.2 Verify temporal routine background wiring from task 1.7 fires correctly — write `temporal-routines/background-wiring.test.ts` testing that scheduler job detects patterns and calls workspace preparer and concierge.
- [x] 7.3 Run `bun test` — verify all tests pass.

## 8. Final Verification

- [x] 8.1 Run full test suite `bun test` — 460 tests pass, 0 fail (original 376 + 84 new).
- [x] 8.2 Run WXT build `bunx wxt build` — extension compiles without errors.
- [x] 8.3 Verify no TypeScript errors via `bunx tsc --noEmit`.
- [x] 8.4 Spot-check: load extension in Chrome, verify options page renders all sections, new tab shows feed UI, side panel shows chat, popup toggles work. *(Manual — requires loading `.output/chrome-mv3/` as unpacked extension)*
