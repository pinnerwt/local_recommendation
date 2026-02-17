# Hardcoded Constants & LLM Calls Reference

> Auto-generated inventory of every hardcoded constant, magic number, system prompt, and LLM integration point in the codebase. Cross-referenced against `TESTING_AND_DEBUGGING_GUIDE.md` with discrepancies noted.

---

## Table of Contents

1. [LLM Architecture Overview](#1-llm-architecture-overview)
2. [LLM System Prompts (Complete Inventory)](#2-llm-system-prompts-complete-inventory)
3. [LLM Infrastructure Constants](#3-llm-infrastructure-constants)
4. [Feature Constants — Predictive Pre-load](#4-feature-constants--predictive-pre-load)
5. [Feature Constants — Web Summaries](#5-feature-constants--web-summaries)
6. [Feature Constants — Auto-Interactions](#6-feature-constants--auto-interactions)
7. [Feature Constants — Content Filter](#7-feature-constants--content-filter)
8. [Feature Constants — Discovery Feed](#8-feature-constants--discovery-feed)
9. [Feature Constants — Temporal Routines](#9-feature-constants--temporal-routines)
10. [Feature Constants — Intent Labeling](#10-feature-constants--intent-labeling)
11. [Feature Constants — Browser Agent](#11-feature-constants--browser-agent)
12. [Feature Constants — Extraction Plan Generator](#12-feature-constants--extraction-plan-generator)
13. [Infrastructure Constants — Vector Store & Embeddings](#13-infrastructure-constants--vector-store--embeddings)
14. [Infrastructure Constants — Recommendation Engine](#14-infrastructure-constants--recommendation-engine)
15. [Infrastructure Constants — Storage & Memory](#15-infrastructure-constants--storage--memory)
16. [Infrastructure Constants — Engagement Tracking](#16-infrastructure-constants--engagement-tracking)
17. [Infrastructure Constants — UI & Animation](#17-infrastructure-constants--ui--animation)
18. [Infrastructure Constants — Retry & Resilience](#18-infrastructure-constants--retry--resilience)
19. [Infrastructure Constants — Content Extraction](#19-infrastructure-constants--content-extraction)
20. [Infrastructure Constants — Tone Classification](#20-infrastructure-constants--tone-classification)
21. [Discrepancies with TESTING_AND_DEBUGGING_GUIDE.md](#21-discrepancies-with-testing_and_debugging_guidemd)

---

## 1. LLM Architecture Overview

The codebase uses a **dependency-injection pattern** for all LLM integration:

```
Feature index.ts (system prompt + user message)
    → sendMessage('requestCompletion', { messages, featureId })
        → background/handlers.ts (retry + token counting + history)
            → OpenAiCompatibleClient (infra/llm/client.ts)
                → POST {url}/chat/completions (OpenAI-compatible)
```

**Key design decisions:**
- LLM config (`url`, `apiKey`, `model`) is user-configured in Settings — never hardcoded
- All system prompts are hardcoded inline in feature `index.ts` files
- JSON responses are extracted via shared `extractJsonFromLlm()` utility
- Streaming uses a separate port-based connection (`browser-agent-stream`) with `<think>` tag stripping
- Token counting uses `gpt-tokenizer` library, tracked per `featureId`
- All non-streaming requests are wrapped with `withRetry()` (exponential backoff)

**Feature IDs used across the system:**
`'predictive-preload'` | `'web-summaries'` | `'auto-interactions'` | `'content-filter'` | `'discovery-feed'` | `'temporal-routines'` | `'browser-agent'` | `'system'`

> **Changed:** `'intent-labeling'` removed — the feature no longer makes LLM calls (reason generation was deleted; scoring uses embeddings only).

---

## 2. LLM System Prompts (Complete Inventory)

### Prompt 1 — Predictive Pre-load Summarization

| Field | Value |
|-------|-------|
| **File** | `src/features/predictive-preload/index.ts:238` |
| **Feature ID** | `predictive-preload` |
| **Streaming** | No |
| **Returns** | Plain text |

```
System: "Summarize this web page content in 2-3 concise sentences."
User:   {content.slice(0, 4000)}
```

### Prompt 2 — Web Summaries Content Extraction

| Field | Value |
|-------|-------|
| **File** | `src/features/web-summaries/index.ts:62-66` |
| **Feature ID** | `web-summaries` |
| **Streaming** | No |
| **Returns** | Plain text |

```
System: "Summarize what content a user would find at this URL in 2-3 sentences
         based on the URL and context."
User:   {url}
```

### Prompt 3 — Web Summaries Query Summarization

| Field | Value |
|-------|-------|
| **File** | `src/features/web-summaries/index.ts:74-77` |
| **Feature ID** | `web-summaries` |
| **Streaming** | No |
| **Returns** | JSON: `{ bullets: [{text, citations: [1,2,...]}], sources: [{index, url, title}] }` |

```
System: "You are a search result summarizer. Given a query and source contents,
         produce a consolidated summary as bullet points with citation numbers.
         Return JSON: { bullets: [{text, citations: [1,2,...]}],
                        sources: [{index, url, title}] }"
User:   JSON.stringify({ query: searchQuery, sources })
```

### ~~Prompt 4 — Auto-Interactions Tone Analysis~~ (REMOVED)

> **Replaced by local go_emotions classifier** (`SamLowe/roberta-base-go_emotions`, quantized INT8, ~125MB). Tone analysis no longer makes LLM calls. The local classifier runs in a dedicated web worker within the offscreen document via `src/infra/tone/tone-worker.ts`. See [Infrastructure Constants — Tone Classification](#infrastructure-constants--tone-classification) for details.

### Prompt 5 — Auto-Interactions Reply Generation

| Field | Value |
|-------|-------|
| **File** | `src/features/auto-interactions/index.ts:77-82` |
| **Feature ID** | `auto-interactions` |
| **Streaming** | No |
| **Returns** | Plain text |

```
System: "Generate a reply matching this tone:
         ${formalityDirective(toneProfile.formality)}
         ${sentimentDirective(toneProfile.sentiment)}
         ${verbosityDirective(toneProfile.verbosity)}
         Emotions: ${toneProfile.dominantEmotions.map(e => e.label).join(', ')}
         Platform: ${platform}. Max ${maxLength} chars."
User:   {threadContext}
```

> **Changed from previous version:** Prompt no longer embeds raw numeric scores (e.g., `formality=0.7`). Instead, numeric `ToneProfile` values are mapped to categorical LLM directives via `prompt-directives.ts`:
> - `formalityDirective(0.2)` → `"Casual tone: use conversational language, contractions, and a relaxed style"`
> - `sentimentDirective(0.8)` → `"Warm sentiment: express positivity, encouragement, and genuine supportiveness"`
> - `verbosityDirective(0.5)` → `"Moderate detail: provide clear explanations with enough context but avoid over-explaining"`
>
> See [Infrastructure Constants — Tone Classification](#20-infrastructure-constants--tone-classification) for directive thresholds.

### ~~Prompt 6 — Intent Labeling Reason Generation~~ (REMOVED)

> **Removed in tone-metrics-overhaul.** The `generateReasons` function and its LLM call have been completely deleted from `src/features/intent-labeling/index.ts` and `scoring.ts`. Reasons are now a static string `'Relevance score computed'` — no LLM call is made. The `cachedParagraphs` variable no longer exists. Badge tooltips now show percentage (e.g., `"High relevance (64%)"`) instead of LLM-generated reason text.

### Prompt 7 — Browser Agent Page Context (System Message)

| Field | Value |
|-------|-------|
| **File** | `src/entrypoints/background/handlers.ts:970-978` |
| **Feature ID** | `browser-agent` |
| **Streaming** | Yes (via port) |
| **Returns** | Injected as system message before user messages |

```
System: "You are a helpful browser assistant. The user is currently viewing this webpage:

         URL: ${pageInfo.url}
         Title: ${pageInfo.title}

         Page Content:
         ${content}
         ${truncated ? '\n\n[Content truncated at 8,000 characters]' : ''}"
```

### Prompt 8 — Browser Agent Plan Context (System Message)

| Field | Value |
|-------|-------|
| **File** | `src/entrypoints/background/handlers.ts:962-967` |
| **Feature ID** | `browser-agent` |
| **Streaming** | Yes (via port) |
| **Returns** | Injected as system message when extraction plan exists |

```
System: "The current domain has an ExtractionPlan for content extraction:

         ${JSON.stringify(plan, null, 2)}

         If the user asks to modify the extraction plan, respond with the updated
         plan as a JSON code block tagged `extraction-plan`. Include only the
         changed fields merged with the existing plan. Example:

         ```extraction-plan
         { "primaryLinkSelector": ".new-selector > a" }
         ```"
```

### Prompt 9 — Extraction Plan Generator

| Field | Value |
|-------|-------|
| **File** | `src/infra/extraction/plan-generator.ts:26-47` |
| **Feature ID** | Used via `llmCall` dep (wired in handlers) |
| **Streaming** | No |
| **Returns** | JSON: `ExtractionPlan` |

```
System/User (single prompt):
"Generate a JSON extraction plan for the following domain and HTML structure.
Domain: ${domain}
The plan must have this exact schema:
{ "version": 1, "domain": string, "selectors": Record<string, string>,
  "transforms": Array<{ field: string, op: string }>,
  "contentSelector": string, "stripSelectors": string[],
  "primaryLinkSelector": string }
All selector values MUST be valid CSS selectors (e.g. '#id', '.class', 'tag',
'tag.class', '.parent > .child', 'tag[attr="value"]').
Do NOT output raw HTML elements or tags.
Valid ops: "extractNumber", "extractText", "trim"
"primaryLinkSelector" targets the primary content links on this page...
Do NOT target navigation links, metadata badges, footer links, or site chrome.
The CSS selector should target <a> elements (e.g. '.titleline > a', '.result__a',
'a.story-link').
Respond with ONLY the JSON, no markdown fences or explanation.

Example for news.example.com:
{"version":1,"domain":"news.example.com","selectors":{"title":".story .title",
"score":".story .score"},"transforms":[{"field":"score","op":"extractNumber"}],
"contentSelector":"#main-content","stripSelectors":[".nav",".footer",".ads"],
"primaryLinkSelector":".story > a.title-link"}

HTML:
${html.slice(0, 5000)}"
```

---

## 3. LLM Infrastructure Constants

### `src/infra/llm/client.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_FLUSH_INTERVAL_MS` | `100` | Stream chunk buffer flush interval (ms) |

### `src/infra/llm/prompt-cache.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_TTL_MS` | `300_000` (5 min) | Prompt cache time-to-live |

### `src/entrypoints/background/handlers.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `ENGAGEMENT_BUFFER_KEY` | `'engagement_event_buffer'` | Storage key for engagement events |
| `CUSUM_STATE_KEY` | `'cusum_detector_state'` | Storage key for CUSUM detector state |
| `FETCH_TAB_TIMEOUT_MS` | `10_000` | Timeout for fetching tab content (10s) |
| `PAGE_CONTENT_LIMIT` | `8_000` | Max page content chars sent to LLM |

### `src/infra/storage/state-store.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `LLM_HISTORY_CAP` | `100` | Max LLM history entries stored |
| `PERF_METRICS_CAP` | `200` | Max performance metric entries stored |

LLM history entries truncate messages to **200 chars** each, responses to **500 chars**.

---

## 4. Feature Constants — Predictive Pre-load

### `src/features/predictive-preload/predictor.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `MAX_PREDICTIONS` | `3` | Maximum predictions shown in bubble |
| `MIN_LINK_TEXT_LENGTH` | `8` | Links with shorter text are filtered |
| `GENERIC_ANCHORS` | Set: `'read more'`, `'click here'`, `'learn more'`, `'see more'`, `'view all'`, `'next'`, `'previous'`, `'→'`, `'←'` | Filtered out generic anchor texts |

### `src/features/predictive-preload/pre-summarizer.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `MIN_CONFIDENCE` | `0.3` | Minimum confidence to attempt summarization |
| `MAX_SUMMARIES` | `1` | Only top prediction gets pre-summarized |

### `src/features/predictive-preload/page-topic-extractor.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `CLUSTER_THRESHOLD` | `0.7` | Embedding similarity threshold for topic clustering |
| `MAX_CLUSTERS` | `5` | Maximum topic clusters extracted |

### `src/features/predictive-preload/index.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `BUBBLE_ATTR` | `'data-predictive-preload-bubble'` | DOM attribute for bubble element |
| Bubble position | `right: 16px; bottom: 16px` | Fixed bottom-right corner |
| Bubble width | `320px` | Bubble width |
| Bubble z-index | `2147483647` | Maximum z-index |
| Content truncation | `content.slice(0, 4000)` | Max chars sent to LLM |
| Min content for LLM | `content.length < 20` | Skip LLM if content too short |

---

## 5. Feature Constants — Web Summaries

### `src/features/web-summaries/query-detector.ts`

| Engine | Detection Logic |
|--------|----------------|
| Google | `/(^|\.)google\./.test(hostname)` AND `pathname === '/search'` AND `?q=` param |
| Bing | `hostname === 'bing.com' \|\| 'www.bing.com'` AND `pathname === '/search'` AND `?q=` param |
| DuckDuckGo | `hostname === 'duckduckgo.com' \|\| 'www.duckduckgo.com'` AND `pathname === '/' \|\| ''` AND `?q=` param |

### `src/features/web-summaries/summarizer.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `MAX_SOURCES` | `5` | Maximum sources summarized per query |

### `src/features/web-summaries/index.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| Results slice | `.slice(0, 10)` | Max search results extracted from page |

---

## 6. Feature Constants — Auto-Interactions

### `src/features/auto-interactions/index.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `SOCIAL_PLATFORMS` | `['github.com', 'linkedin.com']` | Domains where feature activates |
| GitHub thread selector | `'.timeline-comment .comment-body'` | CSS selector for GitHub thread content |
| LinkedIn thread selector | `'.feed-shared-update-v2__description'` | CSS selector for LinkedIn post content |
| Twitter char limit | `280` | Platform-specific character limit |

### `src/features/auto-interactions/tone-profiler.ts`

No hardcoded constants — relies on injected `classifyTone` (local classifier) and `buildProfile` (from `emotion-mapper.ts`) deps. **No LLM dependency.**

### `src/features/auto-interactions/reply-generator.ts`

No hardcoded constants — platform limits passed via constructor.

---

## 7. Feature Constants — Content Filter

### `src/features/content-filter/index.ts`

| Constant | Value | Purpose | In Guide? |
|----------|-------|---------|-----------|
| `SECTION_SELECTOR` | `'article, section, [role=main] > div, main > div'` | CSS selector for content sections | No |
| `TOOLTIP_ATTR` | `'data-content-filter-tooltip'` | DOM attribute for tooltips | No |
| `WARNING_ATTR` | `'data-content-filter-warning'` | DOM attribute for warning banner | No |
| `OVERLAY_ATTR` | `'data-content-filter-overlay'` | DOM attribute for overlay root | No |
| `SECTION_ID_ATTR` | `'data-content-filter-section-id'` | DOM attribute for section tracking | No |
| `LOW_SCORE_THRESHOLD` | `30` | Sections below this get dimmed | **Yes** |
| `HIGH_SCORE_THRESHOLD` | `80` | Sections above this get highlighted | **Yes** |
| `TICK_INTERVAL_MS` | `10_000` | Distraction check interval (10s) | **Yes** |
| Dim opacity | `0.3` | Opacity for dimmed sections | **Yes** (as "30% opacity") |
| Highlight border | `3px solid #22c55e` | Green left border for highlights | **Yes** |
| Tooltip background | `#172033` | Dark tooltip background | No |
| Tooltip text color | `#f8fafc` | Light tooltip text | No |
| Tooltip font size | `12px` | Tooltip text size | No |
| Warning background | `#fef2f2` | Red-tinted warning banner background | **Yes** (as "Red warning banner") |
| Warning border | `1px solid #fecaca` | Warning banner bottom border | No |
| Warning text color | `#7f1d1d` | Dark red warning text | No |
| Section text slice | `.slice(0, 1500)` | Max section text for scoring | No |

### `src/features/content-filter/attention-score.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `IDLE_THRESHOLD_SECONDS` | `30` | Seconds idle before score starts decaying |
| `DECREMENT_STEP_SECONDS` | `10` | Score decrements by 1 per this interval |

### `src/features/content-filter/section-dimmer.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DIM_SCORE_THRESHOLD` | `30` | Score below which sections get dimmed |

### `src/features/content-filter/highlighter.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `HIGHLIGHT_THRESHOLD` | `80` | Score above which sections get highlighted |

### `src/features/content-filter/distraction-detector.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `LOW_SCORE_THRESHOLD` | `30` | Low-value content threshold |
| `HIGH_SCORE_THRESHOLD` | `70` | High-value content threshold (resets warning) |
| `WARNING_THRESHOLD_MS` | `120_000` | 2 minutes on low-value content before warning |

> **Note:** `HIGH_SCORE_THRESHOLD` in `distraction-detector.ts` is `70`, not `80` like elsewhere. This is intentional — it means the doom-scroll warning resets at a lower bar than what triggers a highlight.

---

## 8. Feature Constants — Discovery Feed

### `src/features/discovery-feed/feed-assembly.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_MAX_SOURCE_RATIO` | `0.4` | Max ratio of items from a single source |
| `DEFAULT_MIN_DOMAINS_FIRST_TEN` | `3` | Minimum unique domains in first 10 items |
| `DEFAULT_EXPLORATORY_RATIO` | `0.3` | 30% exploratory vs 70% core content |
| `DEFAULT_PAGE_SIZE` | `20` | Items per feed page |
| `EXPLORATORY_SIMILARITY_THRESHOLD` | `0.7` | Similarity cutoff for exploratory classification |

### `src/features/discovery-feed/feed-loader.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `MAX_CACHE_AGE_MS` | `3_600_000` (1 hour) | Feed cache TTL |

---

## 9. Feature Constants — Temporal Routines

### `src/infra/recommendation/temporal-patterns.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DAY_NAMES` | `['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']` | Day abbreviations for pattern matching |
| `MIN_OCCURRENCES` | `5` | Minimum events to form a pattern |
| `MIN_CONFIDENCE` | `0.7` | Minimum confidence for pattern detection |
| `DEFAULT_DECAY_DAYS` | `14` | Events older than 14 days decay |
| `SLOT_SIZE_HOURS` | `2` | Time slots are 2-hour blocks |
| `TOPIC_CLUSTER_THRESHOLD` | `0.7` | Embedding similarity for topic clustering |

### `src/features/temporal-routines/concierge.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `CONTEXT_SWITCH_THRESHOLD_MINUTES` | `15` | Minutes on distraction before suggesting switch |

### `src/features/temporal-routines/workspace-preparer.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_LEAD_TIME_MINUTES` | `5` | Start workspace prep 5 min before routine |
| `DEFAULT_MIN_CONFIDENCE` | `0.8` | Higher confidence bar for auto-opening tabs |

---

## 10. Feature Constants — Intent Labeling

### `src/features/intent-labeling/page-detector.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `LINK_HEAVY_THRESHOLD` | `10` | Min links on page to activate feature |

### `src/features/intent-labeling/scoring.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_BATCH_SIZE` | `15` | Default links scored per batch |
| `MIN_BATCH_SIZE` | `10` | Minimum batch size (clamped) |
| `MAX_BATCH_SIZE` | `20` | Maximum batch size (clamped) |

### `src/features/intent-labeling/badge-logic.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `getBadgeTooltip` green threshold | `score >= 0.5` | Shows `"High relevance (N%)"` |
| `getBadgeTooltip` yellow threshold | `score < 0.5` | Shows `"Moderate relevance (N%)"` |

> **Changed from previous version:** `getBadgeTooltip(score, reason)` → `getBadgeTooltip(score)`. Tooltips now show percentage instead of LLM-generated reason text. The `reason` parameter was removed.

### `src/features/intent-labeling/scoring.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| Static reason | `'Relevance score computed'` | Hardcoded reason string (no LLM call) |

> **Changed from previous version:** `ScoringDeps.generateReasons` has been removed entirely. Reasons are no longer generated by an LLM — the static string `'Relevance score computed'` is used for all scored links.

### `src/features/intent-labeling/index.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `INTENT_BADGE_ATTR` | `'data-intent-badge'` | DOM attribute for badge elements |
| `BADGE_HEX_BY_COLOR` | `{ green: '#22c55e', yellow: '#eab308' }` | Badge color hex values |
| Badge size | `8px` circle | Badge dimensions |
| Main content selector | `'main, article, [role="main"], #content, .content, .main-content'` | `isMainContentLink()` check |

> **Note:** Only `green` and `yellow` badges exist. There is no `red` badge despite what the guide says.
> **Changed from previous version:** `cachedParagraphs` removed. No longer imports `extractJsonFromLlm` or `splitIntoParagraphs`. The feature no longer makes any LLM calls — scoring uses embeddings only.

---

## 11. Feature Constants — Browser Agent

### `src/features/browser-agent/intent-parser.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `VALID_ACTIONS` | `['search', 'navigate', 'extract', 'synthesize', 'integrate']` | Allowed task step actions |

### `src/entrypoints/sidepanel/chat-controller.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `QUICK_ACTIONS` | `[{label: 'Summarize this page', prompt: 'Summarize this page'}, {label: 'Extract key points', prompt: 'Extract key points'}, {label: 'Find all links', prompt: 'Find all links'}, {label: 'Translate this page', prompt: 'Translate this page'}]` | One-click chat actions |
| `STATUS_COLORS` | `{ pending: '#9ca3af', running: '#3b82f6', done: '#22c55e', failed: '#ef4444' }` | Task step status indicator colors |
| User message bg | `#3b82f6` | Blue bubble for user messages |
| Assistant message bg | `#f3f4f6` | Gray bubble for assistant messages |
| System message style | `transparent`, `italic`, `centered`, `12px` | Subtle system message styling |
| `INITIAL_DOMAIN_STATE` | `{ domain: null, reason: null, whitelisted: false, muted: false, loading: true }` | Initial sidepanel domain state |

---

## 12. Feature Constants — Extraction Plan Generator

### `src/infra/extraction/plan-generator.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| HTML truncation | `5000` chars | Max HTML sent to LLM for plan generation |
| Required plan fields | `['version', 'domain', 'selectors', 'transforms', 'contentSelector', 'stripSelectors', 'primaryLinkSelector']` | Validation schema |
| Valid transform ops | `'extractNumber'`, `'extractText'`, `'trim'` | Allowed transform operations (in prompt) |

> **Note:** This entire feature is absent from `TESTING_AND_DEBUGGING_GUIDE.md`.

---

## 13. Infrastructure Constants — Vector Store & Embeddings

### `src/infra/vector-store/vector-store.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `MODEL_ID` | `'all-MiniLM-L6-v2'` | Embedding model identifier |
| `DEDUP_THRESHOLD` | `0.95` | Cosine similarity threshold for deduplication |
| `TOP_K` | `3` | Default number of search results |
| `ALPHA_CHANGE` | `0.13` | EMA alpha for opposing signals (larger = faster change) |
| `ALPHA_REINFORCE` | `0.048` | EMA alpha for reinforcing signals (smaller = slower reinforcement) |

---

## 14. Infrastructure Constants — Recommendation Engine

### `src/infra/recommendation/scorer.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `ONE_HOUR_MS` | `3_600_000` | Milliseconds per hour |
| `HALF_LIFE_HOURS` | `24` | Recency score half-life |
| `DEFAULT_BATCH_SIZE` | `15` | Default scoring batch size |
| `MIN_BATCH_SIZE` | `10` | Minimum batch size |
| `MAX_BATCH_SIZE` | `20` | Maximum batch size |
| `MAX_DWELL_MS` | `300_000` | 5 minutes max dwell for engagement scoring |
| `SCORER_VERSION` | `3` | Scorer algorithm version (bumped from 2 for tone scoring) |
| Scoring weights | `0.40r + 0.20rec + 0.20eng + 0.20tone` | Rebalanced from `0.50/0.25/0.25` to add tone signal |

### `src/infra/recommendation/candidate-gen.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_MIN_POOL_SIZE` | `100` | Minimum candidate pool |
| `DEFAULT_MAX_POOL_SIZE` | `500` | Maximum candidate pool |
| `DEFAULT_SIMILARITY_THRESHOLD` | `0.35` | Topic similarity cutoff for candidates |
| `MIN_POSITIVE_DWELL_MS` | `30_000` | 30s minimum dwell for positive engagement |
| `MIN_POSITIVE_SCROLL_DEPTH` | `50` | 50% scroll depth for positive engagement |

### `src/infra/recommendation/filter.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_DIVERSITY_DECAY` | `0.5` | Diversity penalty decay factor |
| `DEFAULT_DIVERSITY_FLOOR` | `0.25` | Minimum diversity multiplier |
| `DEFAULT_EXPLOIT_RATIO` | `0.7` | 70% exploit / 30% explore ratio |

### `src/infra/recommendation/feedback-tracker.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `HALF_LIFE_MS` | `2_592_000_000` (30 days) | Feedback decay half-life |

### `src/infra/recommendation/signal-collector.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `BOUNCE_THRESHOLD_MS` | `5_000` | Visit under 5s counts as bounce |

---

## 15. Infrastructure Constants — Storage & Memory

### `src/infra/storage/settings.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_LLM_CONFIG` | `{ url: '', apiKey: '', model: '' }` | Empty default LLM config |
| `DEFAULT_FEATURE_TOGGLES` | All 8 features set to `true` | All features enabled by default |
| `SYNC_QUEUE_MAX` | `5000` | Maximum sync queue entries |

### `src/infra/memory/stores.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DB_NAME` | `'tiayn-memory'` | IndexedDB database name |
| `DB_VERSION` | `5` | Current database schema version (bumped from 4 for `emotionPreferences` store) |

### `src/infra/memory/fallback.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `BUFFER_LIMIT` | `1000` | Maximum fallback buffer entries |

### `src/infra/memory/lifecycle.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `EMBEDDINGS_KEEP` | `5` | Embeddings to keep per entry during cleanup |
| `BATCH_SIZE` | `500` | Lifecycle cleanup batch size |

### `src/infra/memory/sync-client.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `PAYLOAD_SIZE_LIMIT` | `1_048_576` (1 MB) | Maximum sync payload size |

### `src/infra/subscription/constants.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `LICENSE_CACHE_TTL` | `259_200_000` (72 hours) | License cache time-to-live |
| `LICENSE_REFRESH_INTERVAL` | `43_200_000` (12 hours) | License refresh interval |

---

## 16. Infrastructure Constants — Engagement Tracking

### `src/infra/engagement/content-item-tracker.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `FALLBACK_SELECTOR` | `'article, [role="article"], .post, .card'` | Default content item selector |
| `POSITIVE_THRESHOLD_MS` | `3000` | 3s dwell = positive engagement |
| `NEGATIVE_THRESHOLD_MS` | `1000` | Under 1s dwell = negative engagement |

---

## 17. Infrastructure Constants — UI & Animation

### `src/infra/ui/shadow-root.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_HOST_ID` | `'web-algorithm-ext-root'` | Shadow DOM host element ID |

### `src/infra/ui/breathing-light.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `STYLE_ATTR` | `'data-breathing-light'` | DOM attribute for breathing light |
| `ANIMATION_NAME` | `'breathing-light'` | CSS animation name |
| Animation duration | `2s ease-in-out infinite` | Breathing animation cycle |
| Shadow blur | `0 0 8px` | Box shadow blur radius |

### `src/entrypoints/settings/components/ColorPickerSection.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_COLOR` | `'#4A90D9'` | Default breathing light color |

### `src/entrypoints/background/icon-toggle.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `ACTIVE_ICON` | `{ 16: '/icons/active-16.png', 32: '/icons/active-32.png' }` | Active state icon paths |
| `INACTIVE_ICON` | `{ 16: '/icons/inactive-16.png', 32: '/icons/inactive-32.png' }` | Inactive state icon paths |

### `src/infra/performance/measure.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `PERF_BUFFER_CAP` | `200` | Maximum performance measurement entries |

### `src/infra/logging/logger.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `RING_BUFFER_MAX` | `500` | Maximum log entries in ring buffer |

---

## 18. Infrastructure Constants — Retry & Resilience

### `src/infra/retry.ts`

| Constant | Default Value | Purpose |
|----------|---------------|---------|
| `maxAttempts` | `3` | Maximum retry attempts |
| `baseDelayMs` | `1000` | Initial retry delay (1s) |
| `maxDelayMs` | `10000` | Maximum retry delay (10s) |

**Retry strategy:** Exponential backoff (1s → 2s → 4s, capped at 10s).
**Retryable errors:** HTTP 429 (rate limit), 5xx (server errors), fetch/network errors.
**Non-retryable:** AbortError, 4xx client errors (except 429).

---

## 19. Infrastructure Constants — Content Extraction

### `src/infra/extraction/paragraph-splitter.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `MAX_PARAGRAPHS` | `15` | Maximum paragraphs extracted |
| `MIN_PARAGRAPH_LENGTH` | `50` | Minimum characters per paragraph |
| `MAX_PARAGRAPH_LENGTH` | `1500` | Maximum characters per paragraph |
| `blockSelectors` | `'p, li, blockquote, h1, h2, h3, h4, h5, h6, td, figcaption, pre, details > summary'` | Block-level element selectors |

### `src/infra/extraction/truncator.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_MAX_TOKENS` | `4000` | Default token limit for content truncation |
| `TRUNCATED_MARKER` | `'\n\n[truncated]'` | Appended when content is truncated |

### `src/infra/extraction/markdown-converter.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `DEFAULT_STRIP_ELEMENTS` | `['script', 'style', 'noscript', 'nav', 'footer', 'header', 'iframe', 'svg']` | Elements removed during HTML→Markdown conversion |

### `src/infra/jobs/queue.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| Job types | `'llm-stream' \| 'embedding-refresh' \| 'recommendation-pipeline' \| 'extraction-plan-gen'` | Valid job queue types |

### `src/infra/jobs/scheduler.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `ALARM_PREFIX` | `'job:'` | Chrome alarm name prefix for scheduled jobs |

---

## 20. Infrastructure Constants — Tone Classification

> **Overhauled in tone-metrics-overhaul.** Local emotion classification replaces all LLM-based tone analysis. The go_emotions model runs in a dedicated web worker within the offscreen document. **ToneProfile fields changed from string enums to continuous 0-1 numeric scores.** Scoring uses quantitative algorithms (Heylighen F-score, Coleman-Liau Index, VAD-weighted valence) instead of heuristic string thresholds.

### `src/infra/tone/types.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `EMOTION_LABELS` | 28 labels (array) | Canonical go_emotions taxonomy: admiration, amusement, anger, annoyance, approval, caring, confusion, curiosity, desire, disappointment, disapproval, disgust, embarrassment, excitement, fear, gratitude, grief, joy, love, nervousness, optimism, pride, realization, relief, remorse, sadness, surprise, neutral |
| `DEFAULT_EMOTION_SCORES` | All `0` except `neutral: 1` | Fallback when model unavailable |
| `DEFAULT_TONE_PROFILE` | `formality: 0.5, verbosity: 0.5, sentiment: 0.469` + default emotions | Fallback profile |
| `ToneProfile.formality` | `number` (0-1) | 0 = casual, 1 = formal. **Changed from `'formal' \| 'casual' \| 'mixed'`** |
| `ToneProfile.verbosity` | `number` (0-1) | 0 = concise, 1 = verbose. **Changed from `'concise' \| 'detailed' \| 'mixed'`** |
| `ToneProfile.sentiment` | `number` (0-1) | 0 = negative, 1 = positive. **Changed from `'positive' \| 'neutral' \| 'critical'`** |

### `src/infra/tone/tone-classifier.ts`

No hardcoded constants — model loading is injected via `deps.loadModel()`.

### `src/infra/tone/emotion-mapper.ts`

> **Overhauled.** Removed `POSITIVE_EMOTIONS`, `NEGATIVE_EMOTIONS`, `deriveFormality`, `deriveSentiment`, `deriveVerbosity`. Now delegates to three dedicated scorer modules.

| Constant | Value | Purpose |
|----------|-------|---------|
| `extractDominantEmotions` default `topK` | `3` | Top 3 emotions extracted by default |
| `buildToneProfile` delegates to | `computeFormality()`, `computeValence()`, `computeVerbosity()` | From formality-scorer, sentiment-scorer, verbosity-scorer respectively |

### `src/infra/tone/formality-scorer.ts` (NEW)

> Uses `wink-pos-tagger` for Part-of-Speech tagging. Blends Heylighen F-score (syntactic) with lexical informality detection.

| Constant | Value | Purpose |
|----------|-------|---------|
| Heylighen F-score formula | `(noun+adj+prep+det−pron−verb−adv−interj+N)/(2×N)` | Syntactic formality measure |
| POS tags: formal | `NN*` (noun), `JJ*` (adj), `IN` (prep), `DT` (det) | Increase formality score |
| POS tags: informal | `PRP*`/`WP*` (pron), `VB*`/`MD` (verb), `RB*`/`WRB` (adv), `UH` (interj) | Decrease formality score |
| Lexical informal density multiplier | `3` | `informalDensity × 3` for lexical scoring |
| Slang patterns | `lol\|omg\|btw\|idk\|smh\|tbh\|ngl\|bruh\|gonna\|wanna\|gotta\|kinda\|sorta\|dunno\|yeah\|yep\|nope\|hey\|yo\|ain't\|imo\|fr\|nah` | Detected as informal tokens |
| Blending alpha | `min(wordCount/200, 0.7)` | Short texts → lexical-dominated; long texts → F-score-dominated |
| Empty text fallback | `0.5` | Neutral formality for empty/whitespace input |

### `src/infra/tone/sentiment-scorer.ts` (NEW)

> VAD-weighted valence computation using NRC VAD Lexicon scores.

| Constant | Value | Purpose |
|----------|-------|---------|
| `NEUTRAL_VALENCE` | `0.469` | Fallback when all emotion scores are 0 |
| Valence formula | `Σ(score × valence × intensity) / Σ(score × intensity)` | Weighted average across all non-zero emotions |

### `src/infra/tone/verbosity-scorer.ts` (NEW)

> Coleman-Liau readability index blended with Type-Token Ratio for vocabulary diversity.

| Constant | Value | Purpose |
|----------|-------|---------|
| Coleman-Liau formula | `CLI = 0.0588L − 0.296S − 15.8` | L = letters per 100 words, S = sentences per 100 words |
| CLI normalization | `clamp(CLI / 16, 0, 1)` | Scale raw CLI to 0-1 range |
| Composite formula | `0.7 × CLI + 0.3 × (1 − TTR)` | 70% readability complexity + 30% vocabulary repetition |
| Empty/single-word fallback | `0.0` | Minimal text → concise |

### `src/infra/tone/vad-constants.ts` (NEW)

> NRC VAD Lexicon v2.1 valence scores and Plutchik intensity hierarchy for all 28 go_emotions labels.

| Constant | Value | Purpose |
|----------|-------|---------|
| `EMOTION_VALENCE` | 28-entry `Record<string, number>` | Valence: 0 = most negative, 1 = most positive. Range: grief=0.059 to joy=0.980 |
| `EMOTION_INTENSITY` | 28-entry `Record<string, number>` | Intensity: primary ~1.0, secondary ~0.7, tertiary ~0.4. Range: neutral=0.1 to love/grief=1.0 |

### `src/infra/tone/prompt-directives.ts` (NEW)

> Maps continuous 0-1 scores to categorical LLM directive strings. Used by auto-interactions reply generation prompt.

| Function | Thresholds | Directives |
|----------|------------|------------|
| `formalityDirective(score)` | `< 0.4` / `< 0.7` / `>= 0.7` | `"Casual tone: ..."` / `"Balanced tone: ..."` / `"Formal tone: ..."` |
| `sentimentDirective(score)` | `< 0.35` / `< 0.65` / `>= 0.65` | `"Critical sentiment: ..."` / `"Neutral sentiment: ..."` / `"Warm sentiment: ..."` |
| `verbosityDirective(score)` | `< 0.3` / `< 0.6` / `>= 0.6` | `"Concise style: ..."` / `"Moderate detail: ..."` / `"Detailed style: ..."` |

### `src/infra/tone/tone-preference-tracker.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `HALF_LIFE_MS` | `7_776_000_000` (90 days) | Tone preference exponential decay half-life |
| Storage key (entries) | `'trackerEntries'` | IndexedDB key for serialized entries |

### `src/infra/tone/tone-profile-storage.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| `PROFILE_KEY` | `'currentProfile'` | IndexedDB key for stored ToneProfile |

### `src/infra/tone/tone-worker.ts`

| Constant | Value | Purpose |
|----------|-------|---------|
| Model name | `'SamLowe/roberta-base-go_emotions'` | HuggingFace model identifier |
| Quantization | `quantized: true` | INT8 quantized (~125MB) |
| Pipeline task | `'text-classification'` | Transformers pipeline task type |
| `top_k` | `null` | Returns all 28 emotion scores (not just top-K) |

### `src/features/auto-interactions/tone-profiler.ts`

> **Changed:** `mergeProfiles` now averages formality, sentiment, and verbosity numerically: `(existing.field + incoming.field) / 2`. Previously it just replaced with the incoming profile's string values.

### `src/entrypoints/background/handlers.ts` (tone-related additions)

| Constant | Value | Purpose |
|----------|-------|---------|
| `computeCosineSimilarity` | Cosine similarity function | Computes tone match between candidate emotions and user preferences |
| `toneScore` range | `[-1, 1]` | −1 = active mismatch, 0 = no data, +1 = perfect match |
| Offscreen message type | `'offscreen:classifyTone'` | Message type for tone classification via offscreen worker |

---

## 21. Discrepancies with TESTING_AND_DEBUGGING_GUIDE.md

### HIGH severity

| # | Section | Guide Says | Code Reality |
|---|---------|-----------|--------------|
| 1 | Intent Labeling (7) | "Red/Dimmed: Likely distraction/clickbait" | **No red badge exists.** `BadgeColor` type is `'green' \| 'yellow'` only. `BADGE_HEX_BY_COLOR` has no `red` key. |

### MEDIUM severity

| # | Section | Guide Says | Code Reality |
|---|---------|-----------|--------------|
| 2 | Browser Agent (8) Quick Actions | `"What's on this page?"` | `"Summarize this page"` |
| 3 | Browser Agent (8) Quick Actions | `"Summarize in 3 bullets"` | `"Extract key points"` |
| 4 | Browser Agent (8) Quick Actions | `"Find related articles"` | `"Find all links"` |
| 5 | Browser Agent (8) Quick Actions | *(not mentioned)* | `"Translate this page"` exists in code but not in guide |
| 6 | UI/UX (9) Breathing Light | Default color: `#3b82f6` (blue) | Default color: `#4A90D9` in `ColorPickerSection.ts` |
| 7 | *(missing section)* | Extraction Plan Generator not documented at all | Full LLM-powered feature exists in `src/infra/extraction/plan-generator.ts` |

### LOW severity

| # | Section | Guide Says | Code Reality |
|---|---------|-----------|--------------|
| 8 | Content Filter (4) | Implies high threshold is 80 everywhere | `distraction-detector.ts` uses `HIGH_SCORE_THRESHOLD = 70` (intentional — doom-scroll warning resets at a lower bar than highlight activation) |
