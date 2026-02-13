## Why

The open web has no algorithm. Users drown in tabs, context-switch constantly, and waste hours on low-value content. Social platforms like TikTok and Twitter solved this for their walled gardens — a recommendation algorithm that predicts intent, curates content, and keeps users productive (or engaged). This extension brings that same algorithmic layer to the entire web: an LLM-powered "For You" page for Chrome that predicts what you need, filters what you don't, and acts on your behalf.

## What Changes

- **New Chrome extension** built with WXT + TypeScript targeting Manifest V3
- **LLM-powered recommendation engine** inspired by Twitter's 3-stage pipeline (candidate generation → scoring → filtering) and TikTok's interest-graph model, adapted for browsing context
- **8 user-facing features**: predictive pre-loading, web summaries, auto-interactions, content filtering, discovery feed, temporal routines, intent labeling, and a browser agent
- **Domain-script generation** system where the LLM generates reusable extraction scripts per domain, cutting token usage by 90%+ on repeat visits
- **Domain whitelist model** — all domains blacklisted by default, enabled per-domain via icon click
- **Configurable breathing light effect** on extension-opened tabs
- **One-click mute** for 1 hour

## Capabilities

### New Capabilities

- `extension-core`: WXT scaffold, manifest config, domain whitelist/blacklist management, icon toggle (enable/disable per domain), 1-hour mute, breathing light effect on extension-opened tabs (configurable color)
- `llm-provider`: OpenAI-compatible API client (url, apiKey, model), streaming via fetch + ReadableStream, token counting/tracking, prompt caching, and domain-script generation/caching system for token optimization
- `user-profiling`: Browsing signal collection (dwell time, scroll depth, click depth, return visits, quick bounces), user embedding construction via LLM topic extraction, temporal pattern detection (time-of-day × activity correlation), feedback tracking with temporal decay
- `content-extraction`: Page HTML → Markdown conversion, script/style/image stripping, semantic truncation to fit context windows, readability scoring, and integration with cached domain scripts
- `recommendation-engine`: 3-stage pipeline (candidate generation from history/bookmarks/similar content → LLM-based relevance scoring with recency decay → filtering with diversity discount and feedback fatigue), explore/exploit balancing (70/30 split), adaptive quality factor
- `predictive-preload`: Context-aware next-page prediction based on current page content + user history, pre-summarization of predicted destinations, "Up Next" bubble UI overlay
- `web-summaries`: Multi-source topic summarization triggered by search queries, "Live Thread" UI injected at top of browser with bullet-point summaries and citations from top articles
- `auto-interactions`: Tone-profiling from user's historical responses, "Suggested Reply" button on social/collaborative pages (LinkedIn, GitHub, etc.), one-click comment generation matching user's voice
- `content-filter`: Real-time "Attention Score" tracking, distraction detection on current page, visual dimming/collapsing of low-value sections, highlighting of high-value data points
- `discovery-feed`: New Tab override with TikTok-style vertical feed of "Micro-Insights" — AI-extracted snippets from research papers, blogs, and niche sources matching current research context
- `temporal-routines`: Time × day pattern learning, workspace preparation automation (pre-open tabs at predicted state), notification-based "digital concierge" prompts
- `intent-labeling`: Visual badge injection on link-heavy pages (Hacker News, Google Search), color-coded relevance labels (green/yellow/red) based on active project goals
- `browser-agent`: Chat-to-action interface (side panel), multi-step task execution (search → filter → synthesize → integrate), API integrations for external services (Notion, etc.)
- `settings-page`: Unified configuration UI for LLM provider (url, apiKey, model), feature toggles per capability, breathing light color picker, domain whitelist management, cached script viewer/editor, token usage dashboard

### Modified Capabilities

_None — greenfield project, no existing specs._

## Impact

- **Dependencies**: WXT framework, @webext-core/messaging (type-safe messaging), turndown (HTML→Markdown), tiktoken-compatible tokenizer, React (content script UI via shadow DOM)
- **APIs**: OpenAI-compatible chat completions (streaming), Chrome Storage API (local + session), Chrome Tabs/Scripting APIs, Chrome Side Panel API, Chrome Alarms API (temporal routines)
- **Permissions**: `storage`, `activeTab`, `scripting`, `tabs`, `sidePanel`, `alarms`, `notifications`, host_permissions `<all_urls>` (gated by domain whitelist logic)
- **Architecture**: Background service worker as LLM gateway + state coordinator, content scripts with Shadow DOM UI overlays, settings/popup/newtab/sidepanel as separate entrypoints
- **Testing**: Bun test runner, co-located `*.test.ts` files, TDD approach per AGENTS.md
