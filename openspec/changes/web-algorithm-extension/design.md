## Context

Greenfield Chrome extension (Manifest V3) built with WXT + TypeScript. The extension acts as an LLM-powered recommendation algorithm for the open web — predicting user intent, curating content, and automating browsing tasks. Inspired by Twitter's 3-stage recommendation pipeline and TikTok's interest-graph model.

Key constraints:
- MV3 service worker: 30s idle timeout, no DOM access, ~10MB heap
- All LLM calls use OpenAI-compatible API (configurable url, apiKey, model)
- Domains blacklisted by default; whitelist per-domain via icon click
- TDD with Bun test runner, co-located `*.test.ts` files
- WXT file-based entrypoints convention

## Goals / Non-Goals

**Goals:**
- Architect an extension where the service worker is a thin, restartable orchestrator — not a monolith
- Handle long-running LLM tasks (streaming, recommendation pipeline) reliably despite MV3 suspension
- Share state consistently across 6 extension contexts (background, content, popup, sidepanel, newtab, options)
- Make features independently toggleable and lazily loaded
- Minimize LLM token costs via declarative extraction plans and caching
- Keep content script injection lightweight — one mount point, multiple features

**Non-Goals:**
- Custom ML model training or fine-tuning (we use LLM calls, not traditional ML pipelines)
- Cross-browser support beyond Chrome (MV3 only for now)
- Social features / multi-user collaboration
- On-device LLM inference (all inference is API-based)
- Mobile browser support

## Decisions

### D1: Service Worker as Thin Orchestrator + Offscreen Document for Heavy Work

**Decision**: The background service worker handles routing, state authority, and short tasks only. All LLM streaming, recommendation pipeline scoring, and user embedding refresh run in an offscreen document.

**Alternatives considered**:
- _Keep-alive patterns in service worker_: Brittle; Chrome can still suspend. Relies on hacks (`chrome.runtime.sendMessage` loops) that Google actively discourages.
- _Web Worker from service worker_: Workers spawned from service workers inherit the same lifecycle — suspended when the parent is.
- _All work in content scripts_: Content scripts can't make cross-origin API calls without CORS issues; also pollutes page performance.

**Rationale**: MV3 suspension is the default, not the exception. Offscreen documents have their own lifecycle (~100MB heap), and a checkpointed job queue means work resumes cleanly after any suspension. The service worker spawns the offscreen document on demand via an `OffscreenManager`.

**Structure**:
```
Service Worker (orchestrator)
  ├─ OffscreenManager → creates/destroys offscreen document on demand
  ├─ State Store → chrome.storage.local (persistent) + chrome.storage.session (ephemeral)
  ├─ Message Router → typed RPC dispatch to all contexts
  └─ Job Scheduler → chrome.alarms for periodic tasks (embedding refresh, temporal routines)

Offscreen Document (heavy compute)
  ├─ LLM Client → fetch + ReadableStream streaming, batched chunk forwarding
  ├─ Recommendation Engine → 3-stage pipeline
  ├─ Job Queue → IndexedDB-backed, checkpointed, resumable
  └─ User Embedding Builder → topic extraction from browsing history
```

### D2: Centralized State with Typed Subscriptions

**Decision**: The service worker is the single authority for all shared state. Other contexts read/observe via typed RPC + `chrome.storage.onChanged` subscriptions.

**State partitioning**:

| Store | Data | Why |
|-------|------|-----|
| `chrome.storage.local` | LLM config, domain whitelist, feature toggles, breathing light color, user preferences | Persists across restarts, syncs to all contexts |
| `chrome.storage.session` | Mute-until timestamp, active tab states, current session context | Ephemeral, cleared on browser restart |
| IndexedDB (offscreen) | Browsing history signals, user embeddings, cached extraction plans, recommendation cache, job queue | Large data, structured queries, one writer (offscreen) |

**Alternatives considered**:
- _Each context manages its own state_: Split-brain risk — whitelist enforcement inconsistent between popup and content script.
- _Redux-like store in background_: Over-engineering for extension context; `chrome.storage` already provides persistence + change events.

**Rationale**: `chrome.storage.onChanged` is the native pub/sub mechanism. Combined with typed message contracts (via `@webext-core/messaging`), every context gets real-time updates without polling.

### D3: Single Content Script with Feature Registry

**Decision**: One content script bootstrap per page, mounting one ShadowRoot. Features register as modules and are lazy-loaded based on toggles + page heuristics.

**Alternatives considered**:
- _Separate content script per feature_: Multiple injections = duplicated MutationObservers, competing DOM access, Shadow DOM stacking issues, harder to coordinate.
- _No Shadow DOM (direct DOM injection)_: Styles bleed into page, page CSS breaks extension UI.

**Rationale**: A single mount point with a feature registry keeps injection lightweight. Each feature module exports `{ id, shouldActivate(url, pageContext), mount(container), unmount() }`. The bootstrap checks domain whitelist, then activates matching features.

```
Content Script Bootstrap
  ├─ Domain whitelist check (early exit if blacklisted)
  ├─ ShadowRoot mount (one per page)
  ├─ Feature Registry
  │   ├─ predictive-preload → "Up Next" bubble
  │   ├─ web-summaries → "Live Thread" bar
  │   ├─ auto-interactions → "Suggested Reply" button
  │   ├─ content-filter → dimming/highlighting overlay
  │   ├─ intent-labeling → badge injection on links
  │   └─ breathing-light → border effect on extension-opened tabs
  ├─ Signal Collector (dwell time, scroll depth, clicks)
  └─ Content Extractor (HTML → markdown, or run cached extraction plan)
```

### D4: Declarative Extraction Plans (Not Executable Scripts)

**Decision**: Store extraction logic as JSON configs (CSS selectors + attribute/text operations + post-processing rules), not as LLM-generated executable JavaScript strings.

**Schema example**:
```json
{
  "version": 1,
  "domain": "news.ycombinator.com",
  "selectors": {
    "title": ".titleline > a",
    "score": ".score",
    "comments": ".subline a:last-child"
  },
  "transforms": [
    { "field": "score", "op": "extractNumber" },
    { "field": "comments", "op": "extractNumber" }
  ],
  "contentSelector": ".comment-tree",
  "stripSelectors": [".reply-link", ".navs"]
}
```

**Alternatives considered**:
- _Store executable JS strings from LLM_: `eval()` or `new Function()` — massive security risk, CSP violations in MV3, impossible to audit or version.
- _Always send full page to LLM_: Works but costs 10-100x more tokens per page visit.

**Rationale**: A small interpreter in the content script executes the declarative plan. Plans are versioned, auditable, and safe. The LLM generates plans (structured output / JSON mode), and the interpreter is a fixed, tested code path.

### D5: Recommendation Pipeline Architecture

**Decision**: Adapt Twitter's 3-stage pipeline for browser context, running in the offscreen document.

**Stage 1 — Candidate Generation** (fast, no LLM):
- In-network: Recent browsing history, bookmarks, frequently visited domains
- Out-of-network: Content-similar pages via user embedding similarity
- Trending: Time-sensitive content matched to user interests
- Pool: ~100-500 candidates

**Stage 2 — Scoring** (LLM-assisted):
- Relevance: cosine similarity between user embedding and page topic vector
- Recency: exponential decay (24h half-life)
- Engagement prediction: based on historical dwell time for similar content
- Batch LLM calls for semantic scoring (batch 10-20 candidates per call)

**Stage 3 — Filtering & Ranking** (fast, no LLM):
- Diversity discount: exponential position-based penalty per domain (decay=0.5, floor=0.25)
- Feedback fatigue: penalty from negative signals with 30-day recovery
- Explore/exploit: 70% familiar content, 30% novel discoveries
- Domain whitelist enforcement

**Rationale**: Separating stages means Stage 1 and 3 are fast (no API calls), and Stage 2 can be batched to minimize LLM round-trips. The pipeline is checkpointed — if suspended mid-scoring, it resumes from the last scored batch.

### D6: Streaming Architecture — Batched Chunk Forwarding

**Decision**: LLM streaming responses are parsed in the offscreen document and forwarded to the requesting context in batched deltas (50-150ms intervals), not per-token.

**Alternatives considered**:
- _Forward every token as a message_: Message overhead causes jank, especially in content scripts.
- _Wait for full response_: Defeats the purpose of streaming; bad UX for chat interface.

**Rationale**: Batching at 50-150ms gives smooth UX while keeping message volume manageable. The offscreen document accumulates chunks and flushes on a timer.

### D7: Job Queue for Long-Running Tasks

**Decision**: IndexedDB-backed job queue in the offscreen document with explicit checkpointing.

**Job schema**:
```typescript
interface Job {
  id: string;
  type: 'llm-stream' | 'embedding-refresh' | 'recommendation-pipeline' | 'extraction-plan-gen';
  input: Record<string, unknown>;
  stage: string;
  checkpoint: Record<string, unknown>;
  status: 'pending' | 'running' | 'paused' | 'done' | 'failed';
  createdAt: number;
  updatedAt: number;
}
```

The service worker schedules jobs via `chrome.alarms` (for periodic tasks like embedding refresh) and direct messages (for on-demand tasks like LLM streaming). If the offscreen document is destroyed, the service worker re-creates it and the job resumes from its last checkpoint.

### D8: Code Organization — Feature Modules + Shared Infrastructure

**Decision**: Organize by feature domain with shared infrastructure, wired from WXT entrypoints.

```
src/
  features/
    predictive-preload/
      index.ts                  # Feature module (shouldActivate, mount, unmount)
      predictive-preload.test.ts
    web-summaries/
      index.ts
      web-summaries.test.ts
    auto-interactions/
    content-filter/
    discovery-feed/
    temporal-routines/
    intent-labeling/
    browser-agent/
  infra/
    messaging/
      contracts.ts              # Typed message definitions
      rpc.ts                    # RPC client/server
      messaging.test.ts
    storage/
      settings.ts               # storage.defineItem declarations
      state-store.ts            # Centralized state manager
      storage.test.ts
    llm/
      client.ts                 # OpenAI-compatible streaming client
      token-counter.ts          # tiktoken-compatible counter
      prompt-cache.ts           # Response caching layer
      llm.test.ts
    jobs/
      queue.ts                  # IndexedDB job queue
      scheduler.ts              # Alarm-based scheduling
      jobs.test.ts
    extraction/
      interpreter.ts            # Declarative plan executor
      plan-generator.ts         # LLM-based plan generation
      markdown-converter.ts     # HTML → Markdown via turndown
      extraction.test.ts
    recommendation/
      pipeline.ts               # 3-stage orchestrator
      candidate-gen.ts          # Stage 1
      scorer.ts                 # Stage 2
      filter.ts                 # Stage 3
      user-embedding.ts         # Topic vector management
      recommendation.test.ts
    ui/
      shadow-root.ts            # ShadowRoot mounting utilities
      breathing-light.ts        # Border effect component
      feature-registry.ts       # Content script feature loader
      ui.test.ts
entrypoints/
  background.ts                 # Wires: state store, message router, offscreen manager, job scheduler
  content.ts                    # Wires: feature registry, signal collector, content extractor
  popup/index.html              # Domain toggle, mute button
  sidepanel/index.html          # Browser agent chat UI
  newtab/index.html             # Discovery feed
  options/index.html            # Full settings page
  offscreen.ts                  # Wires: LLM client, job queue, recommendation engine
```

**Rationale**: Features are isolated and independently testable. Infrastructure is shared but decoupled. WXT entrypoints are thin wiring layers. This makes it easy to toggle features, add new ones, or refactor infrastructure without touching feature code.

### D9: Messaging Contract — Typed RPC

**Decision**: Use `@webext-core/messaging` with a defined protocol map for all cross-context communication.

```typescript
// src/infra/messaging/contracts.ts
interface ProtocolMap {
  // Settings
  getSettings(): Settings;
  updateSettings(patch: Partial<Settings>): void;
  
  // Domain management
  isDomainWhitelisted(domain: string): boolean;
  toggleDomain(domain: string): boolean;
  muteDomain(domain: string, durationMs: number): void;
  
  // LLM
  streamCompletion(request: CompletionRequest): string; // returns job ID
  cancelStream(jobId: string): void;
  
  // Features
  getFeatureToggles(): FeatureToggles;
  toggleFeature(featureId: string, enabled: boolean): void;
  
  // Recommendations
  getRecommendations(context: BrowsingContext): RecommendedPage[];
  
  // Signals
  reportSignal(signal: UserSignal): void;
  
  // Extraction
  getExtractionPlan(domain: string): ExtractionPlan | null;
  generateExtractionPlan(domain: string, goal: string): string; // returns job ID
}
```

## Risks / Trade-offs

**[Offscreen document lifecycle]** → Chrome allows only one offscreen document at a time and may close it for inactivity. **Mitigation**: OffscreenManager in service worker tracks state, re-creates on demand, jobs resume from IndexedDB checkpoints.

**[LLM API costs]** → Multiple features making LLM calls can accumulate costs quickly. **Mitigation**: Declarative extraction plans eliminate repeat-visit costs. Batch scoring calls. Token budget system in settings with per-feature limits. Token usage dashboard for visibility.

**[Content script performance]** → Signal collection (scroll depth, dwell time) + feature UI + DOM observation on every whitelisted page. **Mitigation**: Passive event listeners, `IntersectionObserver` for scroll depth, `requestIdleCallback` for non-critical work. Feature activation gated by page heuristics (don't run intent-labeling on pages without link lists).

**[User embedding staleness]** → Embedding refreshed periodically, not real-time. **Mitigation**: Short refresh interval (every 2-4 hours via `chrome.alarms`), plus incremental updates when significant new signals arrive.

**[IndexedDB concurrency]** → Multiple contexts shouldn't write to the same store. **Mitigation**: Single writer pattern — offscreen document owns large data stores (history, embeddings, jobs). Service worker owns settings stores. Content scripts are read-only + signal reporters.

**[Privacy]** → Browsing history and page content sent to external LLM API. **Mitigation**: All data processing gated by domain whitelist. Clear disclosure in settings. Option to use local/self-hosted LLM endpoint. No data sent without explicit domain opt-in.

**[Streaming chunk jank]** → High-frequency message passing between offscreen and content script. **Mitigation**: Batch chunks at 50-150ms intervals. Use `chrome.runtime.Port` for streaming connections (more efficient than `sendMessage` for high-frequency data).

## Open Questions

- **Embedding model**: Should user embeddings use the same configurable LLM, or a separate (cheaper) embedding endpoint? Adding a second API config adds complexity but could save costs significantly.
- **Extraction plan versioning**: When site structure changes and a cached plan breaks, how should we detect and trigger regeneration? Heuristic (extraction yields empty results) or hash-based (DOM structure fingerprint changed)?
- **Feature interaction priority**: When multiple features want to modify the same page element (e.g., content-filter dims a section that intent-labeling wants to badge), which takes precedence? Need a z-index/priority system.
- **Offline behavior**: Should the extension degrade gracefully when the LLM API is unreachable, or fully disable? Some features (extraction plan execution, cached recommendations) could work offline.
