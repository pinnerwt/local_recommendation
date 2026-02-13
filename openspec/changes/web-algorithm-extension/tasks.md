## 1. Project Scaffold & Configuration

- [x] 1.1 Initialize WXT project with TypeScript, React, and Manifest V3 targeting Chrome
- [x] 1.2 Configure Bun test runner with co-located `*.test.ts` pattern
- [x] 1.3 Install core dependencies: `@webext-core/messaging`, `turndown`, React, and a tiktoken-compatible tokenizer
- [x] 1.4 Create directory structure per design D8 (`src/features/`, `src/infra/`, `entrypoints/`)
- [x] 1.5 Configure manifest permissions: `storage`, `activeTab`, `scripting`, `tabs`, `sidePanel`, `alarms`, `notifications`, `offscreen`, and host_permissions `<all_urls>`
- [x] 1.6 Create all WXT entrypoint stubs: `background.ts`, `content.ts`, `popup/`, `sidepanel/`, `newtab/`, `options/`, `offscreen.ts`

## 2. Infrastructure: Typed Messaging (RPC)

- [x] 2.1 Write tests for typed message protocol map (ProtocolMap interface from design D9)
- [x] 2.2 Implement `src/infra/messaging/contracts.ts` — define ProtocolMap with all message types
- [x] 2.3 Write tests for RPC client/server (sendMessage, onMessage with typed contracts)
- [x] 2.4 Implement `src/infra/messaging/rpc.ts` — RPC wrapper around `@webext-core/messaging`

## 3. Infrastructure: Storage & State Management

- [x] 3.1 Write tests for settings storage items (LLM config, domain whitelist, feature toggles, breathing light color)
- [x] 3.2 Implement `src/infra/storage/settings.ts` — `storage.defineItem` declarations for all persistent settings in `chrome.storage.local`
- [x] 3.3 Write tests for centralized state store (read, write, subscribe to changes)
- [x] 3.4 Implement `src/infra/storage/state-store.ts` — state manager using `chrome.storage.local` + `chrome.storage.session` with typed subscriptions via `onChanged`

## 4. Infrastructure: LLM Client

- [x] 4.1 Write tests for OpenAI-compatible API client (config validation, chat completion request format, Authorization header)
- [x] 4.2 Implement `src/infra/llm/client.ts` — configurable client with `url`, `apiKey`, `model`; sends POST to `{url}/chat/completions`
- [x] 4.3 Write tests for SSE streaming parser (parse `data:` lines, emit content deltas, handle `[DONE]`)
- [x] 4.4 Implement streaming support in `client.ts` — `stream: true` mode with fetch + ReadableStream, AbortController cancellation
- [x] 4.5 Write tests for batched chunk forwarding (buffer accumulation, 50-150ms flush interval, final flush on stream end)
- [x] 4.6 Implement batched chunk forwarding in `client.ts` — timer-based buffer flush with configurable interval
- [x] 4.7 Write tests for token counter (input/output counting, per-feature tracking, persistence)
- [x] 4.8 Implement `src/infra/llm/token-counter.ts` — tiktoken-compatible counter with per-feature usage tracking persisted to IndexedDB
- [x] 4.9 Write tests for prompt cache (hash-based lookup, TTL expiration, cache hit/miss marking)
- [x] 4.10 Implement `src/infra/llm/prompt-cache.ts` — hash prompt messages → cache response with configurable TTL

## 5. Infrastructure: Job Queue

- [x] 5.1 Write tests for IndexedDB-backed job queue (create, read, update status, checkpoint, resume from checkpoint)
- [x] 5.2 Implement `src/infra/jobs/queue.ts` — Job interface per design D7, CRUD operations on IndexedDB store
- [x] 5.3 Write tests for alarm-based job scheduler (schedule periodic jobs, fire on alarm, re-create offscreen on demand)
- [x] 5.4 Implement `src/infra/jobs/scheduler.ts` — wraps `chrome.alarms` for periodic tasks, integrates with OffscreenManager

## 6. Infrastructure: Content Extraction

- [ ] 6.1 Write tests for HTML-to-Markdown converter (strip scripts/styles/nav, preserve headings/lists/links/code blocks)
- [ ] 6.2 Implement `src/infra/extraction/markdown-converter.ts` — turndown-based converter with element stripping rules
- [ ] 6.3 Write tests for semantic truncation (paragraph-boundary cuts, heading prioritization, `[truncated]` marker, token budget)
- [ ] 6.4 Add semantic truncation to markdown converter — truncate at paragraph boundaries within configurable token budget
- [ ] 6.5 Write tests for readability scoring (high-quality article >70, low-quality page <30, text-to-markup ratio)
- [ ] 6.6 Implement readability scorer in markdown converter — compute 0-100 score from content density and structural quality
- [ ] 6.7 Write tests for declarative extraction plan interpreter (CSS selector queries, transform operations, strip selectors, fallback on failure)
- [ ] 6.8 Implement `src/infra/extraction/interpreter.ts` — execute JSON extraction plans against DOM, apply transforms (extractNumber, extractText, trim)
- [ ] 6.9 Write tests for extraction plan generator (LLM structured output request, plan schema validation, IndexedDB caching by domain)
- [ ] 6.10 Implement `src/infra/extraction/plan-generator.ts` — send DOM structure to LLM, parse JSON plan response, store in IndexedDB

## 7. Infrastructure: UI Utilities

- [ ] 7.1 Write tests for ShadowRoot mounting (create shadow root, attach container, prevent style leakage)
- [ ] 7.2 Implement `src/infra/ui/shadow-root.ts` — mount/unmount ShadowRoot with isolated style container
- [ ] 7.3 Write tests for breathing light effect (pulsing border animation, configurable color, enable/disable)
- [ ] 7.4 Implement `src/infra/ui/breathing-light.ts` — CSS animation for pulsing border glow, reads color from settings
- [ ] 7.5 Write tests for feature registry (register modules, shouldActivate gating, lazy mount/unmount, toggle integration)
- [ ] 7.6 Implement `src/infra/ui/feature-registry.ts` — registry that loads feature modules with `{ id, shouldActivate, mount, unmount }` interface

## 8. Extension Core: Domain Whitelist, Icon Toggle, Mute

- [ ] 8.1 Write tests for domain whitelist CRUD (add, remove, check, persist to chrome.storage.local, default-blacklist)
- [ ] 8.2 Implement domain whitelist manager in background — `isDomainWhitelisted`, `toggleDomain` handlers on the message router
- [ ] 8.3 Write tests for icon toggle (visual state update on tab change, click toggles whitelist status)
- [ ] 8.4 Implement icon toggle in background — `chrome.action.onClicked` handler, `chrome.action.setIcon` for active/inactive states
- [ ] 8.5 Write tests for mute functionality (store mute-until in session storage, check expiry, 1-hour duration, no persistence across restarts)
- [ ] 8.6 Implement mute handler in background — `muteDomain` handler, session storage timestamp, alarm-based expiry check
- [ ] 8.7 Wire popup UI: domain toggle button and mute button with current state display

## 9. Infrastructure: User Profiling

- [ ] 9.1 Write tests for signal collector (dwell time tracking, scroll depth via IntersectionObserver, click counting, quick bounce detection, return visit detection)
- [ ] 9.2 Implement signal collector as content script module — passive listeners, reports signals to background via RPC
- [ ] 9.3 Write tests for user embedding builder (LLM topic extraction from signals, topic vector storage, incremental merge with exponential moving average)
- [ ] 9.4 Implement `src/infra/recommendation/user-embedding.ts` — embedding construction job in offscreen, scheduled via chrome.alarms every 2-4h
- [ ] 9.5 Write tests for temporal pattern detector (time-slot × day correlation, ≥5 occurrence threshold, 0.7 confidence minimum, 2-week decay)
- [ ] 9.6 Implement temporal pattern detection in user embedding builder — scan history for recurring patterns, store routine entries
- [ ] 9.7 Write tests for feedback tracker (positive/negative signals, 30-day half-life decay, weight reduction over time)
- [ ] 9.8 Implement feedback tracking — record feedback signals with timestamps, apply exponential decay in scoring queries

## 10. Infrastructure: Recommendation Engine

- [ ] 10.1 Write tests for Stage 1 candidate generation (in-network from history, out-of-network from embedding similarity, trending padding, 100-500 pool bounds)
- [ ] 10.2 Implement `src/infra/recommendation/candidate-gen.ts` — query browsing history + bookmarks, filter by engagement signals, pad with trending
- [ ] 10.3 Write tests for Stage 2 scoring (relevance cosine similarity, recency exponential decay 24h half-life, engagement prediction, batched LLM calls 10-20 per batch, checkpointing)
- [ ] 10.4 Implement `src/infra/recommendation/scorer.ts` — multi-dimension scoring with batched LLM calls, checkpoint after each batch
- [ ] 10.5 Write tests for Stage 3 filtering (diversity discount decay=0.5/floor=0.25, feedback fatigue 30-day recovery, explore/exploit 70/30 split, whitelist enforcement)
- [ ] 10.6 Implement `src/infra/recommendation/filter.ts` — apply diversity, fatigue, explore/exploit balancing, domain filtering
- [ ] 10.7 Write tests for pipeline orchestrator (3-stage sequencing, checkpointed resumption, end-to-end candidate→ranked list)
- [ ] 10.8 Implement `src/infra/recommendation/pipeline.ts` — orchestrate stages 1→2→3, run as offscreen job with checkpointing

## 11. Content Script Bootstrap

- [ ] 11.1 Write tests for content script bootstrap (whitelist check early exit, ShadowRoot mount, feature registry activation, signal collector start)
- [ ] 11.2 Implement `entrypoints/content.ts` — bootstrap flow: check whitelist → mount shadow root → activate features → start signal collector → start content extractor

## 12. Feature: Predictive Preload

- [ ] 12.1 Write tests for next-page prediction (analyze page content + outgoing links + history, predict 1-3 pages with confidence, re-evaluate on 50% scroll)
- [ ] 12.2 Implement `src/features/predictive-preload/index.ts` — prediction logic using LLM, shouldActivate for whitelisted pages
- [ ] 12.3 Write tests for pre-summarization (fetch predicted URL, extract + summarize via LLM, cache result, rate-limit to top 3)
- [ ] 12.4 Implement pre-summarization in predictive-preload — background fetch + LLM summarization with caching
- [ ] 12.5 Write tests for "Up Next" bubble UI (render in Shadow DOM bottom-right, show title + summary, click navigates, dismiss records negative signal)
- [ ] 12.6 Implement "Up Next" bubble React component — floating overlay with dismiss, click-to-navigate, mounted via feature registry

## 13. Feature: Web Summaries

- [ ] 13.1 Write tests for search query detection (detect Google/Bing/DuckDuckGo queries, extract search term, only on whitelisted search domains)
- [ ] 13.2 Implement search query detector in `src/features/web-summaries/index.ts` — URL pattern matching + query extraction
- [ ] 13.3 Write tests for multi-source summarization (fetch top 5 results, extract content, LLM consolidation with citations `[1]`-`[5]`)
- [ ] 13.4 Implement multi-source summarizer — fetch + extract + LLM summarize with citation references
- [ ] 13.5 Write tests for "Live Thread" UI (collapsible panel at top of search results, expand/collapse, streaming bullet display, Shadow DOM isolation)
- [ ] 13.6 Implement "Live Thread" React component — collapsible panel, progressive streaming display, mounted via feature registry

## 14. Feature: Auto-Interactions

- [ ] 14.1 Write tests for tone profiling (extract user-authored text from social platforms, LLM tone analysis: formality/verbosity/sentiment, incremental updates)
- [ ] 14.2 Implement tone profiler in `src/features/auto-interactions/index.ts` — detect user content, build tone profile via LLM
- [ ] 14.3 Write tests for "Suggested Reply" button injection (detect comment inputs on social platforms, inject button in Shadow DOM, skip non-whitelisted)
- [ ] 14.4 Implement reply button injection — DOM detection for input fields on LinkedIn/GitHub/etc, button component
- [ ] 14.5 Write tests for reply generation (extract parent thread context, LLM generate reply matching tone profile, respect platform length limits, regenerate option)
- [ ] 14.6 Implement reply generator — LLM call with tone profile + thread context, insert draft into input, regenerate button

## 15. Feature: Content Filter

- [ ] 15.1 Write tests for Attention Score computation (0-100 based on embedding relevance, decrease on idle engagement >30s)
- [ ] 15.2 Implement Attention Score tracker in `src/features/content-filter/index.ts` — page-level score computed via user embedding
- [ ] 15.3 Write tests for distraction detection (warn after >2min on sections <30 score, no warning on >70 sections)
- [ ] 15.4 Implement distraction detector — timer-based monitoring of engagement sections, non-intrusive notification
- [ ] 15.5 Write tests for section dimming (opacity 0.3 overlay on sections <30, click un-dims with positive feedback, toggle off removes all)
- [ ] 15.6 Implement visual dimming overlay — CSS overlay on low-value sections, click handler for un-dim
- [ ] 15.7 Write tests for high-value highlighting (background accent on sections >80, hover tooltip with relevance reason)
- [ ] 15.8 Implement highlighting — subtle accent styles on high-value elements, tooltip component

## 16. Feature: Discovery Feed

- [ ] 16.1 Write tests for New Tab override page (renders instead of default, loads recommendations from cache or fresh)
- [ ] 16.2 Implement `entrypoints/newtab/` — React page that loads personalized feed from recommendation engine
- [ ] 16.3 Write tests for Micro-Insight card component (displays insight + source + domain + date + relevance tag, click navigates to source)
- [ ] 16.4 Implement Micro-Insight card React component with vertical scroll animation
- [ ] 16.5 Write tests for feed assembly (diversity across source types ≤40% per type, ≥3 domains in first 10, 30% exploratory)
- [ ] 16.6 Implement feed assembly logic — query recommendation engine, enforce diversity constraints, infinite scroll pagination
- [ ] 16.7 Write tests for feed interaction signals (card click → positive signal, scroll-past <1s → negative signal)
- [ ] 16.8 Implement feed signal reporting — report engagement signals to user-profiling via RPC

## 17. Feature: Temporal Routines

- [ ] 17.1 Write tests for workspace preparation (pre-open tabs 5min before routine with confidence >0.8, apply breathing light, respect mute state)
- [ ] 17.2 Implement workspace preparation in `src/features/temporal-routines/index.ts` — alarm-triggered tab opening with breathing light
- [ ] 17.3 Write tests for digital concierge notifications (morning briefing, context-switch suggestion after 15min distraction, per-routine disable)
- [ ] 17.4 Implement notification prompts — `chrome.notifications` integration with click actions and per-routine toggle

## 18. Feature: Intent Labeling

- [ ] 18.1 Write tests for link-heavy page detection (>10 links in main content area triggers badges, <10 skips)
- [ ] 18.2 Implement page detector in `src/features/intent-labeling/index.ts` — DOM analysis for link density
- [ ] 18.3 Write tests for color-coded badge injection (green ≥0.7, yellow ≥0.4, red <0.4, tooltip with relevance reason, progressive rendering)
- [ ] 18.4 Implement badge component — small colored dot next to links, hover tooltip, injected via Shadow DOM
- [ ] 18.5 Write tests for batched relevance scoring (batch 10-20 links per LLM call, cache scores per URL, grey badge while pending)
- [ ] 18.6 Implement scoring — batch LLM calls for link relevance, cache results, update badges progressively

## 19. Feature: Browser Agent

- [ ] 19.1 Write tests for side panel chat interface (message history, text input, session persistence in chrome.storage.session)
- [ ] 19.2 Implement `entrypoints/sidepanel/` — React chat UI with message list and input
- [ ] 19.3 Write tests for intent parsing and step planning (LLM decomposes command → step list, includes current page context)
- [ ] 19.4 Implement intent parser in `src/features/browser-agent/index.ts` — LLM-based command parsing with step display
- [ ] 19.5 Write tests for multi-step task execution (step status tracking: pending/running/done/failed, cancel at any step, failed step halts with explanation)
- [ ] 19.6 Implement task executor — sequential step runner with status updates, cancel support, error display
- [ ] 19.7 Write tests for external service adapter (Notion API integration, missing API key prompt, extensible adapter interface)
- [ ] 19.8 Implement service adapter framework — standardized integration interface with Notion as first adapter

## 20. Settings Page

- [ ] 20.1 Write tests for LLM provider config UI (url/apiKey/model inputs, masked API key with reveal, "Test Connection" validation, error display)
- [ ] 20.2 Implement LLM config section in `entrypoints/options/` — React form with persist-on-change to chrome.storage.local
- [ ] 20.3 Write tests for feature toggle list (all 8 features listed, toggle reflects state, toggle persists and takes effect immediately)
- [ ] 20.4 Implement feature toggles section — list all capabilities with on/off switches
- [ ] 20.5 Write tests for breathing light color picker (color selection saves to storage, default blue, real-time update)
- [ ] 20.6 Implement color picker component — color input that writes to chrome.storage.local
- [ ] 20.7 Write tests for domain whitelist management UI (list domains sorted, add with validation, remove with deactivation, search/filter)
- [ ] 20.8 Implement domain whitelist management section — searchable list with add/remove controls
- [ ] 20.9 Write tests for extraction plan viewer/editor (list by domain, JSON editor, validate before save, delete triggers regen)
- [ ] 20.10 Implement extraction plan manager section — list view, JSON editor modal, delete with confirmation
- [ ] 20.11 Write tests for token usage dashboard (aggregate totals, per-feature breakdown, time period filter: today/week/month/all)
- [ ] 20.12 Implement token usage dashboard — query token tracking data, render bar chart / table with time filter

## 21. Entrypoint Wiring & Offscreen Document

- [ ] 21.1 Write tests for OffscreenManager (create on demand, destroy on idle, re-create after suspension, single instance)
- [ ] 21.2 Implement OffscreenManager in background service worker — `chrome.offscreen.createDocument` lifecycle management
- [ ] 21.3 Wire `entrypoints/background.ts` — initialize state store, message router, offscreen manager, job scheduler
- [ ] 21.4 Wire `entrypoints/offscreen.ts` — initialize LLM client, job queue consumer, recommendation engine
- [ ] 21.5 Wire `entrypoints/content.ts` — initialize feature registry, signal collector, content extractor with whitelist gate

## 22. Integration & End-to-End Verification

- [ ] 22.1 Write integration test: domain whitelist flow (blacklisted by default → icon click → whitelisted → features activate → icon click → deactivated)
- [ ] 22.2 Write integration test: LLM streaming flow (config → stream request → batched chunks → completion signal)
- [ ] 22.3 Write integration test: recommendation pipeline (signals → embedding → candidates → scores → filtered results)
- [ ] 22.4 Write integration test: content extraction flow (page load → extraction plan check → interpret or generate → markdown output)
- [ ] 22.5 Verify all features register and activate correctly via feature registry on a whitelisted page
- [ ] 22.6 Verify settings page reads/writes all configuration values correctly across browser restarts
