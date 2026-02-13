## Why

All 8 features have their core business logic fully implemented and tested (376 tests, 710 assertions), but 5 of 8 feature modules have empty or minimal `mount()` methods, and 3 of 4 React UI pages are stubs. The extension cannot be used by a real user because the settings page shows "Configuration UI goes here," the new tab feed shows "Micro-Insights feed goes here," the side panel chat shows "Chat interface goes here," and features 4-8 don't render anything into the DOM. This change bridges the gap from tested logic to a working extension.

## What Changes

- **Options page (`options/App.tsx`)**: Compose the 6 existing headless logic components (LlmConfigSection, FeatureTogglesSection, ColorPickerSection, DomainWhitelistSection, ExtractionPlanSection, TokenUsageSection) into a rendered React settings UI with forms, inputs, toggles, and color picker.
- **New Tab page (`newtab/App.tsx`)**: Build a TikTok-style vertical feed of Micro-Insight cards using the existing feed-assembly, feed-loader, feed-signals, and micro-insight-card modules.
- **Side Panel (`sidepanel/App.tsx`)**: Build a chat interface for the browser agent using the existing chat-state, intent-parser, task-executor, and service-adapter modules.
- **Content filter `mount()`**: Wire distraction-detector, attention-score, section-dimmer, and highlighter to actual DOM sections — apply opacity overlays to low-value sections, highlight borders on high-value elements.
- **Intent labeling `mount()`**: Wire scoring, badge-logic, and page-detector to inject color-coded badges next to links on link-heavy pages (Hacker News, Google Search, etc.).
- **Temporal routines `mount()`**: Wire workspace-preparer and concierge to the job scheduler so routines fire at predicted times.
- **Discovery feed `mount()`**: Wire the feed feature module to the new tab page React component.
- **Browser agent `mount()`**: Wire the browser agent feature module to the side panel chat UI, connect intent-parser → task-executor pipeline with LLM calls.

## Capabilities

### New Capabilities

None. All capabilities are already specified.

### Modified Capabilities

None. No spec-level requirements are changing. This change completes the implementation of existing specs — specifically the UI rendering and DOM wiring that the specs already require but that remain unbuilt.

## Impact

- **Affected entrypoints**: `options/App.tsx`, `newtab/App.tsx`, `sidepanel/App.tsx` (rewritten from stubs to full React components)
- **Affected feature modules**: `content-filter/index.ts`, `intent-labeling/index.ts`, `temporal-routines/index.ts`, `discovery-feed/index.ts`, `browser-agent/index.ts` (mount/unmount implementations completed)
- **Affected content script**: `content.tsx` line 64 TODO for browser-agent registration will be resolved
- **Dependencies**: No new npm packages — all required libraries (React, WXT, Turndown, gpt-tokenizer) are already installed
- **Testing**: Each wired feature module and UI page needs co-located `*.test.ts` files per AGENTS.md conventions. Existing 376 tests must continue passing.
