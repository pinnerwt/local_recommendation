## Why

Features that extract links from pages (predictive-preload, intent-labeling, web-summaries) each use their own hardcoded extraction logic — generic `querySelectorAll('a[href]')` or per-site CSS selectors (Google, Bing, DuckDuckGo). This breaks on sites like Hacker News where navigation links pollute the LLM context and structurally similar elements (story link vs. site badge) get conflated. Meanwhile, the ExtractionPlan infrastructure — which already uses an LLM to generate per-domain CSS selectors and caches them — exists but is completely disconnected from these features. Wiring them together replaces brittle hardcoded rules with automatic, LLM-driven, per-domain extraction that works on any site.

## What Changes

- **BREAKING**: Remove hardcoded search engine selectors from web-summaries (`a:has(h3)` for Google, `.b_algo a` for Bing, `.result__a` for DuckDuckGo). Web-summaries will use ExtractionPlan selectors instead, meaning a plan must exist (auto-generated or manual) for search result extraction to work.
- Extend the `ExtractionPlan` schema with a `primaryLinkSelector` field — the CSS selector for the page's main content links (story links on HN, result links on Google, post links on Reddit, etc.). The LLM generates this alongside existing fields.
- Replace `extractOutgoingLinks()` in predictive-preload and `isMainContentLink()` in intent-labeling with ExtractionPlan-driven link extraction. When a plan exists for the domain, features use `primaryLinkSelector`. When no plan exists, features fall back to current generic behavior.
- Auto-generate ExtractionPlan on first visit to a whitelisted domain (if no cached plan exists), instead of requiring manual generation from settings.
- Add a "Generate extraction plan" button in the sidebar header (next to the gear icon) that triggers plan generation for the current domain and shows progress.
- Add an extraction plan visualizer that highlights matched elements on the page when viewing a plan — overlay outlines on elements matching each selector in the plan so the user can see what the LLM picked.
- Allow the user to ask the LLM to update specific fields of the extraction plan via the sidebar chat (e.g., "change primaryLinkSelector to .titleline > a" or "add .nav to stripSelectors").

## Capabilities

### New Capabilities
- `extraction-plan-visualizer`: Overlay UI that highlights DOM elements matching each selector in the current domain's ExtractionPlan. Activated from sidebar. Shows color-coded outlines per field (e.g., blue for primaryLinkSelector, red for stripSelectors, green for contentSelector).
- `extraction-plan-chat-edit`: Chat-driven editing of ExtractionPlan fields. The user describes what to change in natural language, the LLM interprets the request, updates the cached plan, and the visualizer reflects changes live.

### Modified Capabilities
- `content-extraction`: Extend ExtractionPlan schema with `primaryLinkSelector` field. Add auto-generation on first whitelisted domain visit. Update plan-generator prompt to include the new field.
- `web-summaries`: Remove hardcoded per-engine selectors. Use ExtractionPlan's `primaryLinkSelector` (or a `searchResultSelector` if the plan distinguishes) to extract search result links. Fall back to generic extraction if no plan exists.
- `intent-labeling`: Replace `isMainContentLink()` semantic HTML filter with ExtractionPlan's `primaryLinkSelector`. When no plan exists, fall back to current behavior.
- `predictive-preload`: Replace `extractOutgoingLinks()` blanket extraction with ExtractionPlan-filtered extraction. When no plan exists, fall back to current behavior.
- `sidebar-quick-actions`: Add "Generate extraction plan" button in sidebar header alongside existing gear icon.

## Impact

- **ExtractionPlan schema** (`contracts.ts`): New required field `primaryLinkSelector`. Existing cached plans missing this field will need migration or regeneration.
- **plan-generator.ts**: Prompt update to request `primaryLinkSelector`. Validation update for new field.
- **interpreter.ts**: May need new method to extract links (not just text content) using a plan.
- **web-summaries/index.ts**: Removal of `extractSearchResults()` variants for Google/Bing/DDG. New dependency on ExtractionPlan lookup.
- **intent-labeling/index.ts**: Removal of `isMainContentLink()`. New dependency on ExtractionPlan lookup.
- **predictive-preload/index.ts**: Replacement of `extractOutgoingLinks()`. New dependency on ExtractionPlan lookup.
- **Content script bootstrap** (`content/index.tsx`): New auto-generation trigger during bootstrap for domains without cached plans.
- **Side panel UI**: New button in header, new visualizer overlay component, new chat command handler for plan editing.
- **Background handlers** (`handlers.ts`): New message type for auto-generation trigger from content script. Possible new message for plan field updates.
- **Settings page**: ExtractionPlanSection may need UI updates to reflect new `primaryLinkSelector` field.
