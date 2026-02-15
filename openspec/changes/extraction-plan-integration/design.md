## Context

Features that extract links from pages (predictive-preload, intent-labeling, web-summaries) each maintain their own extraction logic — hardcoded per-site CSS selectors or generic `querySelectorAll('a[href]')`. The `ExtractionPlan` infrastructure already exists: an LLM generates per-domain CSS selectors, caches them, and an interpreter can execute them. But these two systems are completely disconnected. This design connects them.

**Current state:**
- `ExtractionPlan` schema: `{ version, domain, selectors, transforms, contentSelector, stripSelectors }`
- Plan generation: triggered manually from settings page, cached per domain in `extractionPlanCache`
- Plan consumption: only `ExtractionPlanInterpreter` for structured data extraction (text content, not link extraction)
- Features: each has its own link extraction — `extractOutgoingLinks()` (all links), `isMainContentLink()` (semantic HTML filter), hardcoded per-engine selectors

**Key files:**
- Schema: `src/infra/messaging/contracts.ts` (`ExtractionPlan` interface)
- Generator: `src/infra/extraction/plan-generator.ts`
- Interpreter: `src/infra/extraction/interpreter.ts`
- Cache: `src/infra/storage/state-store.ts` (`getCachedExtractionPlan`, `setCachedExtractionPlan`)
- Sidebar: `src/entrypoints/sidepanel/App.tsx` (header with gear button at lines 336-348)
- Chat: `src/entrypoints/sidepanel/chat-controller.ts` (stream-based LLM chat)
- Content bootstrap: `src/entrypoints/content/index.tsx` (`bootstrapContentScript`)

## Goals / Non-Goals

**Goals:**
- Extend `ExtractionPlan` with `primaryLinkSelector` so the LLM identifies the main content links per domain
- Auto-generate plans on first visit to a whitelisted domain (no manual settings trigger required)
- Have predictive-preload, intent-labeling, and web-summaries consume the plan for link extraction
- Provide a sidebar button to trigger plan (re)generation for the current page
- Visualize what each plan selector matches on the live page
- Allow editing plan fields via the sidebar chat

**Non-Goals:**
- Per-page-type plans (e.g., different plan for HN front page vs. HN comment page). One plan per domain for now.
- Real-time plan regeneration when a site's HTML structure changes. Users can manually regenerate.
- Replacing the existing `ExtractionPlanInterpreter` for structured data extraction — it continues to work as-is.
- Making the visualizer work in the shadow DOM isolation layer. It highlights elements on the host page directly.

## Decisions

### D1: ExtractionPlan schema — add `primaryLinkSelector` only

**Decision:** Add one new field `primaryLinkSelector: string` to `ExtractionPlan`. This is the CSS selector for the page's main content links.

**Alternatives considered:**
- Add multiple fields (`navigationSelector`, `metadataLinkSelector`, `searchResultSelector`). Rejected — over-engineered for now. `primaryLinkSelector` + existing `stripSelectors` covers the need. The LLM prompt instructs it to target "the links a user would click to read content, not navigation or metadata."
- Make `primaryLinkSelector` optional. Rejected — it should be required for new plans. Old cached plans missing the field are treated as if no plan exists (fallback to generic behavior), which naturally triggers regeneration.

**Migration:** Existing cached plans without `primaryLinkSelector` will be treated as stale. The validator won't reject them, but features will ignore plans missing the field and fall back to current behavior. Auto-generation on next visit will produce an updated plan.

### D2: Plan resolution — lazy generation triggered from content script bootstrap

**Decision:** During `bootstrapContentScript()`, after domain whitelist check passes, the content script sends `getExtractionPlan` to background. If no plan exists (or it's stale), it sends `generateExtractionPlan` with the current page's HTML. Generation happens asynchronously — features activate immediately with whatever plan is available (or none). When generation completes, features that support hot-reload can re-mount.

**Flow:**
```
Content script bootstrap
  → sendMessage('getExtractionPlan', { domain })
  → if null or missing primaryLinkSelector:
      → sendMessage('generateExtractionPlan', { domain, html: document.documentElement.outerHTML })
      → features activate with fallback behavior
      → on plan ready: stored in cache (available for next page load / feature re-mount)
  → if plan exists:
      → pass plan to feature activation
```

**Alternatives considered:**
- Blocking: wait for plan generation before activating features. Rejected — plan generation requires an LLM call (1-5s). Blocking page enhancement for that long is unacceptable.
- Background-only trigger (on whitelist event). Rejected — background doesn't have page HTML. Would need a round-trip to content script to get it.

**Why content script triggers:** It has access to `document.documentElement.outerHTML` (needed for the LLM prompt) and already runs on whitelisted domains.

### D3: Feature integration — plan passed via activation context

**Decision:** Extend the `FeatureModule.mount()` signature to accept an optional `ExtractionPlan`. Features that extract links check for `plan.primaryLinkSelector` first. If present, they use `document.querySelectorAll(plan.primaryLinkSelector)`. If absent, they fall back to their current behavior.

**Affected features:**
| Feature | Current extraction | With plan |
|---|---|---|
| predictive-preload | `querySelectorAll('a[href]')` → all links | `querySelectorAll(plan.primaryLinkSelector)` → content links only |
| intent-labeling | `querySelectorAll('a[href]')` filtered by `isMainContentLink()` | `querySelectorAll(plan.primaryLinkSelector)` → replaces semantic filter |
| web-summaries | Hardcoded per-engine selectors | `querySelectorAll(plan.primaryLinkSelector)` → works on any search engine |

**Alternatives considered:**
- Shared utility function that features call independently. Rejected — duplicates plan lookup logic. Better to resolve once and pass.
- Global state / event bus. Rejected — couples features to a shared singleton. Passing via mount context is explicit and testable.

### D4: Sidebar "Generate Plan" button — header icon next to gear

**Decision:** Add a small icon button in the sidebar header, to the left of the existing gear icon. Both buttons share the same flex row with `marginLeft: 'auto'` on a wrapper div. Clicking triggers:
1. Get current tab's domain via `chrome.tabs.query`
2. Get current tab's HTML via `chrome.scripting.executeScript` (or message to content script)
3. Call `sendMessage('generateExtractionPlan', { domain, html })`
4. Show a brief loading state on the button (spinner)
5. On completion, show a checkmark and optionally activate the visualizer

**Why not a quick action button:** Quick actions live in the empty chat state and disappear once messages exist. The plan button should always be accessible.

### D5: Visualizer — content script overlay triggered from sidebar

**Decision:** The visualizer is a new feature module (`extraction-plan-visualizer`) that, when activated, queries all selectors from the current plan and overlays colored outlines on matched elements.

**Color mapping:**
| Field | Color | Meaning |
|---|---|---|
| `primaryLinkSelector` | Blue (`#3b82f6`) | Main content links |
| `contentSelector` | Green (`#22c55e`) | Readable content area |
| `stripSelectors` | Red (`#ef4444`) | Elements that get stripped |
| `selectors.*` | Purple (`#8b5cf6`) | Named extraction fields |

**Activation flow:**
1. User clicks plan button or a "Visualize" toggle in sidebar
2. Sidebar sends a message to the content script (via `chrome.tabs.sendMessage` or a new message type)
3. Content script activates the visualizer module, which reads the cached plan and applies outlines
4. Outlines use `outline: 2px dashed <color>` with a small floating label showing the field name
5. Clicking an outlined element copies its CSS selector path to clipboard (future enhancement)

**Deactivation:** Toggling off removes all outlines. Navigating away cleans up automatically via `unmount()`.

### D6: Chat-driven plan editing — LLM interprets edits, returns updated plan JSON

**Decision:** When the user's chat message relates to the extraction plan (e.g., "change primaryLinkSelector to .titleline > a"), the browser-agent LLM handles it naturally. The system prompt is enhanced with the current domain's plan (if one exists), plus instructions for how to respond to plan edit requests.

**How it works:**
1. The browser-agent stream handler in background already has access to `getExtractionPlan`
2. When building the system prompt for the LLM, if a plan exists for the current domain, append it as context
3. The system prompt includes: *"If the user asks to modify the extraction plan, respond with the updated plan as a JSON code block tagged `extraction-plan`. Only include the changed fields."*
4. The chat frontend detects `extraction-plan` code blocks in the assistant response
5. It renders an "Apply changes" button below the code block
6. Clicking "Apply" sends `generateExtractionPlan` (or a new `updateExtractionPlan`) message to background with the merged plan
7. The visualizer refreshes if active

**Alternatives considered:**
- Dedicated plan editing UI (form fields, dropdowns). Rejected — the chat is more flexible, handles arbitrary edits, and leverages the LLM's understanding of CSS selectors.
- Intercepting messages before the LLM. Rejected — adds complexity. The LLM can handle plan editing as part of its general capability.

### D7: Plan generator prompt update

**Decision:** Update `buildPrompt()` in `plan-generator.ts` to request `primaryLinkSelector` in the schema. The prompt addition:

```
"primaryLinkSelector": string — CSS selector that matches the primary content links
on this page. These are the links a user would click to read content: story titles on
news aggregators, search result links on search engines, post titles on forums.
Do NOT target navigation links, metadata badges, footer links, or site chrome.
The selector should match <a> elements directly.
```

The validator in `validatePlan()` is updated to require `primaryLinkSelector` as a string field.

## Risks / Trade-offs

**[Risk] LLM generates incorrect `primaryLinkSelector`** → Mitigation: Visualizer lets users see what the selector matches. Chat editing lets them fix it. Fallback behavior ensures features still work (just noisier). Plans are cached but easily regenerable.

**[Risk] Auto-generation LLM cost on every new whitelisted domain** → Mitigation: Generation happens once per domain and is cached indefinitely. The plan prompt uses only the first 5000 chars of HTML (already truncated in `buildPrompt`). Cost is amortized over all future visits.

**[Risk] Breaking change for web-summaries removes hardcoded engine support** → Mitigation: Auto-generation means Google/Bing/DDG will get plans on first visit. But if the user visits a search engine before auto-generation completes (first page load), web-summaries won't extract results for that one page load. On reload, the cached plan will be available. Acceptable trade-off — the feature already requires LLM config to function at all.

**[Risk] `primaryLinkSelector` doesn't distinguish link types within content area** → Mitigation: On HN, `.titleline > a` correctly targets only story links (not site badges, not comment links). The LLM prompt explicitly instructs it to target "links a user would click to read content." If insufficient for a specific site, the user can refine via chat editing.

**[Risk] Stale plans after site redesign** → Mitigation: The sidebar regeneration button provides manual refresh. Future enhancement: detect selector match failures (0 elements matched) and auto-suggest regeneration.

**[Trade-off] Plan resolved once per page load, not hot-reloaded** → On first visit to a new domain, features use fallback behavior for that page load. The plan is available on next navigation. Acceptable — avoids complexity of mid-page feature re-mounting.
