## Context

The extension has 14 fully-specified capabilities with production-ready infrastructure (LLM client, storage, messaging, extraction, recommendation engine, job scheduler, offscreen manager). All 8 features have core business logic implemented and unit-tested (376 tests, 710 assertions). However, the extension is non-functional for end users because:

- 3 of 4 React pages are stubs (options, newtab, sidepanel — only popup is built)
- 5 of 8 feature modules have empty or minimal `mount()` methods
- The offscreen `main.ts` wiring is a comment-only stub
- No background handler connects the recommendation pipeline, temporal pattern detection, or LLM completion forwarding to the job scheduler

The codebase follows established patterns:
- **Styling**: Inline `React.CSSProperties` objects (no CSS framework)
- **Communication**: Typed `sendMessage()`/`onMessage()` RPC via `@webext-core/messaging`
- **Headless components**: Factory functions with dependency injection (`createXSection(deps)`)
- **Feature modules**: `FeatureModule` interface with `shouldActivate`, `mount(container)`, `unmount()`
- **Shadow DOM isolation**: Features mount into a shadow root container via `mountShadowRoot()`
- **React bootstrap**: `ReactDOM.createRoot` with `StrictMode` wrapper

## Goals / Non-Goals

**Goals:**
- Every React page (options, newtab, sidepanel) renders functional UI backed by real logic components
- Every feature module `mount()` creates DOM elements, wires deps to messaging, and runs lifecycle (intervals, observers, cleanup)
- The content script registers all 8 features (resolve the browser-agent TODO on line 64)
- The offscreen document bootstraps LLM client, job queue consumer, and recommendation pipeline
- Background handlers are extended for missing RPC endpoints (requestCompletion, getRecommendations, getExtractionPlan, generateExtractionPlan, getTokenUsage)
- Co-located `*.test.ts` files cover new mount logic and React components
- Existing 376 tests continue to pass

**Non-Goals:**
- Adding new npm dependencies (all needed libraries are installed)
- Changing the FeatureModule interface or messaging contracts
- Implementing new business logic — only wiring existing logic to UI/DOM
- Building a production-polished design system (inline styles matching popup are sufficient)
- Implementing actual third-party service adapters (Notion, Google Docs) — the adapter registry pattern is enough for now; concrete adapters are a separate change

## Decisions

### D1: React pages consume headless sections via `useEffect` + `useState`

Each headless section (e.g., `createLlmConfigSection(deps)`) returns a controller with `load()`, `save()`, `getState()`. React components will:
1. Instantiate the controller once (via `useRef`) with deps wired to `sendMessage()`
2. Call `controller.load()` in `useEffect` on mount
3. Mirror controller state into React state via `useState`
4. Forward user interactions to controller methods, then re-sync state

**Alternative considered**: Converting headless sections to React hooks. Rejected because the headless pattern enables the existing tests to run without React/DOM, and TDD policy means we shouldn't break them.

### D2: Feature module DOM wiring uses `sendMessage()` for all LLM/data calls

Feature `mount()` implementations will call `sendMessage('requestCompletion', ...)` for LLM work and other RPC endpoints for data. This keeps the content script lightweight (no direct LLM client instantiation) and routes all heavy processing through the background service worker → offscreen document.

**Alternative considered**: Passing LLM client directly to features. Rejected because content scripts can't hold long-lived connections, and the background → offscreen architecture is already scaffolded.

### D3: Content filter uses MutationObserver for section detection

The content filter `mount()` will:
1. Query existing DOM sections (`article`, `section`, `main > div`, etc.)
2. Score each section's text content via `sendMessage('requestCompletion', ...)` with a topic-extraction prompt
3. Apply inline `opacity: 0.3` for dimmed sections and `border-left: 3px solid #22c55e` for highlighted sections
4. Watch for new sections via `MutationObserver` and score them as they appear
5. Clean up observer and restore styles on `unmount()`

**Alternative considered**: Using the existing `AttentionScoreTracker` directly in the content script. Decided to use it — it accepts `getUserEmbedding` and `getPageTopics` deps which can be wired via messaging. The tracker runs in the content script; the LLM embedding fetch goes through background.

### D4: Intent labeling injects badges via DOM insertion after anchor elements

The intent labeling `mount()` will:
1. Use `detectLinkHeavyPage()` to check if page qualifies (>10 links)
2. Extract all links from main content area
3. Call `scoreLinks()` with deps wired to `sendMessage('requestCompletion', ...)` for batched LLM scoring
4. Insert a small `<span>` badge after each `<a>` element with color from `getBadgeColor()`
5. Add tooltip via `title` attribute from `getBadgeTooltip()`
6. Show grey badges initially, update progressively as scores arrive via `onProgress` callback

### D5: Temporal routines wire to background job scheduler, not content script

Temporal routines are background-driven (alarm-based), not content-script-driven. The `mount()` in the content script remains a no-op. Instead:
1. The background `index.ts` registers a periodic job (`scheduler.schedule('temporal-check', { periodInMinutes: 30 })`)
2. The job handler runs `TemporalPatternDetector.detect()` against stored browsing events
3. For each high-confidence pattern within the lead-time window, it calls `WorkspacePreparer.prepareForRoutine()` which opens tabs and applies breathing light
4. `DigitalConcierge.morningBriefing()` sends chrome notifications at routine start time

**Alternative considered**: Running temporal detection in the content script. Rejected because temporal routines are tab-opening, notification-sending operations that require background permissions.

### D6: Discovery feed is a React page, not a content script feature

The discovery feed `mount()` in the content script remains minimal (the feature activates on `chrome://newtab` which is handled by WXT's newtab entrypoint, not the content script). The actual UI is in `newtab/App.tsx`:
1. On mount, call `sendMessage('getRecommendations', currentContext)` to get feed items
2. Pass items through `assembleFeed()` for diversity enforcement
3. Render `toCardViewModel()` items as vertically-scrolling cards
4. Report signals via `FeedSignalReporter` on click/scroll-past
5. Implement infinite scroll with `getPage()` pagination

### D7: Browser agent chat is a React page in side panel

The side panel `App.tsx` will:
1. Instantiate `ChatState` with deps wired to `sendMessage()` for session persistence
2. Render message history with role-based styling (user right-aligned, assistant left-aligned)
3. On user submit: add user message, call `sendMessage('requestCompletion', ...)` with chat history
4. Stream assistant response via `createStreamPort('browser-agent-stream')` and append chunks
5. For actionable commands: use `IntentParser` to decompose, display task steps, execute via `TaskExecutor`
6. Each step shows status badge (pending/running/done/failed) with cancel button

### D8: Options page is a single React component with sections

`options/App.tsx` will render all 6 sections vertically with consistent spacing and headings:
1. **LLM Configuration** — url/apiKey/model inputs, test connection button, status indicator
2. **Feature Toggles** — checkbox list of 8 features
3. **Domain Whitelist** — searchable list with add/remove
4. **Breathing Light** — color input with preview, enable/disable toggle
5. **Extraction Plans** — domain list with view/edit/delete, JSON editor for editing
6. **Token Usage** — period selector, aggregate totals, per-feature breakdown table

Each section is a collapsible card. State syncs via `sendMessage('getSettings')` / `sendMessage('updateSettings')` on load/save.

### D9: Background handlers extended for missing RPC endpoints

The `handlers.ts` currently handles domain/settings/toggle messages. It needs to also handle:
- `requestCompletion` → instantiate `OpenAiCompatibleClient` with stored config, forward to offscreen for execution, return job ID
- `cancelCompletion` → abort active stream
- `getRecommendations` → run `RecommendationPipeline` (via offscreen)
- `reportSignal` → store signal, update user embedding periodically
- `getExtractionPlan` / `generateExtractionPlan` → read/generate extraction plans
- `getTokenUsage` → read token usage records

### D10: Offscreen document wires LLM client, job queue, and recommendation engine

`offscreen/main.ts` will:
1. Load LLM config from storage, instantiate `OpenAiCompatibleClient`
2. Listen for messages from background to execute LLM calls (streaming and non-streaming)
3. Run `RecommendationPipeline` when triggered by background
4. Execute extraction plan generation via `PlanGenerator` with LLM

## Risks / Trade-offs

- **[Performance] Content filter scoring all sections via LLM** → Mitigated by batching sections (max 5 per page), caching scores per URL, and using `AttentionScoreTracker`'s fast cosine similarity for initial scoring before falling back to LLM for borderline cases.

- **[UX] Intent labeling grey badges flash before scores arrive** → Mitigated by progressive rendering via `onProgress` callback and keeping grey badge tooltip as "Analyzing relevance..." to set expectations.

- **[Complexity] Offscreen ↔ background ↔ content script message routing** → Mitigated by keeping the existing `sendMessage()` RPC for content↔background, and using `chrome.runtime.sendMessage` for background↔offscreen. All contracts are already typed in `contracts.ts`.

- **[Testing] React component tests need DOM** → Mitigated by testing the headless controllers (already done) and adding lightweight render tests using `linkedom` (already a devDependency) for smoke-testing the React components produce expected DOM structure.

- **[Token cost] Every page visit could trigger LLM calls** → Mitigated by feature toggles (users control which features are active), prompt caching (5-minute TTL in `PromptCache`), extraction plan caching (per-domain), and score caching in intent-labeling.
