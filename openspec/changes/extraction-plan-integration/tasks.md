## 1. ExtractionPlan Schema & Validation

- [x] 1.1 Add `primaryLinkSelector: string` field to `ExtractionPlan` interface in `src/infra/messaging/contracts.ts`
- [x] 1.2 Write tests for updated `validatePlan()` in `src/infra/extraction/extraction.test.ts` — new plans require `primaryLinkSelector`, old plans missing it pass validation but are treated as stale
- [x] 1.3 Update `validatePlan()` in `src/infra/extraction/plan-generator.ts` to require `primaryLinkSelector` as a non-empty string for newly generated plans
- [x] 1.4 Update `ExtractionPlanSection` type guard `hasRequiredFields()` in `src/entrypoints/settings/components/ExtractionPlanSection.ts` to recognize `primaryLinkSelector`

## 2. Plan Generator Prompt Update

- [x] 2.1 Write tests for updated `buildPrompt()` output — verify prompt includes `primaryLinkSelector` in the schema description and LLM instruction text
- [x] 2.2 Update `buildPrompt()` in `src/infra/extraction/plan-generator.ts` to include `primaryLinkSelector` in the required schema and add instruction text: "CSS selector matching primary content links — story titles, search results, post links. Do NOT target navigation, metadata, footer, or site chrome."
- [x] 2.3 Update the `validPlan` fixture in `src/infra/extraction/extraction.test.ts` to include `primaryLinkSelector` field
- [x] 2.4 Update the mock plan in `src/entrypoints/background/handlers.test.ts` to include `primaryLinkSelector`

## 3. Shared Link Extraction Utility

- [x] 3.1 Write tests for a `extractPrimaryLinks(plan?: ExtractionPlan)` utility — with plan uses `primaryLinkSelector`, without plan falls back to `querySelectorAll('a[href]')`
- [x] 3.2 Implement `extractPrimaryLinks()` in `src/infra/extraction/link-extractor.ts` — returns `Array<{ url: string; text: string }>`, filters to HTTP/HTTPS, trims textContent

## 4. Auto-generation from Content Script Bootstrap

- [x] 4.1 Write tests for plan resolution in bootstrap — mock `getExtractionPlan` returning null triggers `generateExtractionPlan`, existing plan is passed through, stale plan (missing `primaryLinkSelector`) triggers regeneration
- [x] 4.2 Add `getExtractionPlan` and `generateExtractionPlan` calls to `bootstrapContentScript()` in `src/entrypoints/content/index.tsx` — resolve plan before feature activation, trigger async generation if missing/stale
- [x] 4.3 Extend `BootstrapDeps` interface with `getExtractionPlan` and `generateExtractionPlan` dependencies
- [x] 4.4 Wire real implementations in the `defineContentScript` main function — `getExtractionPlan` via `sendMessage`, `generateExtractionPlan` via `sendMessage` with `document.documentElement.outerHTML`

## 5. Feature Module Mount Signature

- [x] 5.1 Write tests verifying `FeatureModule.mount()` accepts optional `ExtractionPlan` parameter
- [x] 5.2 Update `FeatureModule` interface in `src/infra/ui/feature-registry.ts` — add optional `plan?: ExtractionPlan` to `mount()` signature
- [x] 5.3 Update `FeatureRegistry.activateAll()` to accept and pass `ExtractionPlan` to each feature's `mount()`

## 6. Predictive-Preload Integration

- [x] 6.1 Write tests for `extractOutgoingLinks()` with and without plan — with plan uses `primaryLinkSelector`, without uses current `a[href]` behavior
- [x] 6.2 Update `extractOutgoingLinks()` in `src/features/predictive-preload/index.ts` to accept optional `ExtractionPlan` and use `primaryLinkSelector` when available
- [x] 6.3 Update `mount()` in predictive-preload to receive plan from activation context and pass to `extractOutgoingLinks()`

## 7. Intent-Labeling Integration

- [x] 7.1 Write tests for link selection with and without plan — with plan uses `primaryLinkSelector`, without falls back to `isMainContentLink()`
- [x] 7.2 Update `mount()` in `src/features/intent-labeling/index.ts` to use `plan.primaryLinkSelector` for anchor selection when plan is available
- [x] 7.3 Keep `isMainContentLink()` as fallback — used when no plan exists

## 8. Web-Summaries Integration

- [x] 8.1 Write tests for link extraction with plan — verify `primaryLinkSelector` is used, verify fallback to generic `a[href]` extraction
- [x] 8.2 Remove hardcoded `extractSearchResults()` variants (Google `a:has(h3)`, Bing `.b_algo a`, DuckDuckGo `.result__a`) from `src/features/web-summaries/index.ts`
- [x] 8.3 Replace with ExtractionPlan-driven extraction — use `plan.primaryLinkSelector` when available, fall back to generic `a[href]` extraction
- [x] 8.4 Update `src/features/web-summaries/mount.test.ts` to test plan-driven extraction instead of per-engine selectors

## 9. Sidebar "Generate Plan" Button

- [x] 9.1 Write tests for plan generation button rendering in sidebar header — button appears next to gear, has correct aria-label
- [x] 9.2 Add plan generation icon button to header in `src/entrypoints/sidepanel/App.tsx` — positioned left of gear icon, shares flex container
- [x] 9.3 Implement `handleGeneratePlan()` in App.tsx — get current tab domain/HTML, call `sendMessage('generateExtractionPlan', ...)`, manage loading/success/error button state
- [x] 9.4 Write tests for button states — loading spinner during generation, checkmark on success, error indicator on failure, disabled on non-HTTP pages
- [x] 9.5 Add `planGenerating` state to App component and wire button disabled state during active generation

## 10. Extraction Plan Visualizer

- [x] 10.1 Write tests for visualizer overlay logic — given a plan, verify correct elements are outlined with correct colors per field
- [x] 10.2 Create `src/features/extraction-plan-visualizer/index.ts` feature module — `mount()` reads plan, applies `outline: 2px dashed <color>` to matched elements, adds floating labels
- [x] 10.3 Implement color mapping: blue for `primaryLinkSelector`, green for `contentSelector`, red for `stripSelectors`, purple for named `selectors`
- [x] 10.4 Implement floating labels — absolutely positioned, 10px font, semi-transparent background, `pointer-events: none`
- [x] 10.5 Implement `unmount()` — remove all outlines and labels
- [x] 10.6 Write tests for "no plan" state — visualizer shows message suggesting plan generation
- [x] 10.7 Add visualizer toggle message type — sidebar sends `toggleVisualizer` to content script via `chrome.tabs.sendMessage`
- [x] 10.8 Add visualizer toggle button/icon in sidebar (near plan generation button) and wire to send activation/deactivation messages

## 11. Chat-Driven Plan Editing

- [x] 11.1 Write tests for system prompt enhancement — when plan exists for current domain, system prompt includes plan JSON and edit instructions
- [x] 11.2 Update browser-agent stream handler in `src/entrypoints/background/handlers.ts` to inject current domain's plan into the system prompt when available
- [x] 11.3 Write tests for `extraction-plan` code block detection in assistant messages — regex or parser identifies tagged JSON blocks
- [x] 11.4 Implement code block detection utility — parse assistant message content for `` ```extraction-plan `` fenced blocks, extract JSON
- [x] 11.5 Write tests for "Apply changes" button rendering — button appears below detected plan code blocks, clicking merges and saves plan
- [x] 11.6 Update chat message rendering in `src/entrypoints/sidepanel/App.tsx` to detect `extraction-plan` code blocks and render "Apply changes" button
- [x] 11.7 Implement `handleApplyPlanChanges()` — parse JSON from code block, merge with existing plan, call `sendMessage('generateExtractionPlan', ...)` or new `updateExtractionPlan` message, update button state to "Applied"
- [x] 11.8 Write tests for invalid JSON handling — "Apply" shows error message, button remains clickable
- [x] 11.9 Wire visualizer refresh after plan apply — if visualizer is active, send re-render message to content script

## 12. Integration & Cleanup

- [x] 12.1 Update `src/infra/messaging/messaging.test.ts` — update ExtractionPlan fixture to include `primaryLinkSelector`
- [x] 12.2 Update `src/entrypoints/content/content.test.ts` — add tests for plan resolution during bootstrap
- [x] 12.3 Run full test suite (`bun test`) and fix any failures caused by schema changes
- [x] 12.4 Update `src/entrypoints/settings/options-page.test.ts` and `options.test.ts` — verify ExtractionPlanSection works with `primaryLinkSelector` field
- [x] 12.5 Verify end-to-end: whitelist a domain → auto-generation triggers → features use plan → sidebar button regenerates → visualizer shows overlays → chat editing updates plan
