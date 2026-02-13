## Context

This Chrome extension (WXT + TypeScript + React) has 8 features registered via a `FeatureRegistry`. Each feature implements `FeatureModule` with `mount(container)` and `unmount()`. The extension follows a dependency-injection pattern: logic classes accept `Deps` interfaces, and `mount()` is responsible for instantiating them with real implementations.

**Current state:** Three features (predictive-preload, web-summaries, auto-interactions) have fully tested logic classes but their `mount()` functions never wire them. The content-filter feature serves as the reference — its 498-line `mount()` shows the correct pattern: instantiate classes, call `sendMessage('requestCompletion', ...)` for LLM access, use DOM APIs for extraction, and manage lifecycle cleanup in `unmount()`.

**Infrastructure available (no new code needed):**
- `sendMessage('requestCompletion', { messages, featureId })` — LLM bridge via background service worker → `OpenAiCompatibleClient`
- `sendMessage('getRecommendations', context)` — recommendation pipeline
- `sendMessage('reportSignal', signal)` — user signal reporting
- Content extraction: `readability.ts`, `markdown-converter.ts`, `truncator.ts` in `src/infra/extraction/`
- Storage: `state-store.ts` with all CRUD functions
- UI: `BreathingLight` class, `ShadowRoot` isolation

## Goals / Non-Goals

**Goals:**
- Wire `Predictor` + `PreSummarizer` in predictive-preload `mount()` so the "Up Next" bubble shows real LLM-predicted destinations with summaries
- Wire `Summarizer` in web-summaries `mount()` so search result pages show consolidated summaries via LLM
- Wire `ToneProfiler` + `ReplyGenerator` in auto-interactions `mount()` so "Draft Reply" buttons generate context-aware replies via LLM
- Add user goal/topic context to intent-labeling's LLM scoring prompt so badges reflect project-specific relevance
- Replace extraction-plans stub in `section-config.ts` with real storage calls
- Replace `applyBreathingLight` no-op with real content-script messaging

**Non-Goals:**
- Refactoring the existing DI interfaces — they are well-designed and tested
- Adding new message types to the protocol — all needed messages already exist
- Changing the background service worker handlers — they already handle `requestCompletion`, `getRecommendations`, etc.
- Implementing new UI components — all UI exists, just needs data
- Modifying the `FeatureRegistry` activation logic

## Decisions

### Decision 1: LLM bridge pattern — `sendMessage('requestCompletion', ...)` with JSON-structured prompts

All three features need LLM access from content scripts. The pattern is:

```typescript
async function llmCall(prompt: string, featureId: FeatureId): Promise<string> {
  return sendMessage('requestCompletion', {
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ],
    featureId,
  });
}
```

This routes through the background handler which instantiates `OpenAiCompatibleClient` with stored config, tracks token usage, and returns the response. This is how intent-labeling already works (see `batchScore()` in its index.ts).

**Alternative considered:** Direct `OpenAiCompatibleClient` instantiation in content scripts — rejected because content scripts can't access `chrome.storage` directly and the background handler already provides token tracking.

### Decision 2: Content extraction in content scripts — DOM access + Turndown

For features needing to extract page content (predictive-preload's `fetchAndExtract`, web-summaries' `extractContent`):

- **Same-page content:** Use `document.body.innerHTML` → Turndown markdown conversion → truncation. The `markdown-converter.ts` and `truncator.ts` are importable from content scripts.
- **Cross-origin content:** Cannot fetch from content scripts due to CORS. Use `sendMessage` to delegate fetching to the background, or use the extraction plan interpreter if a cached plan exists.

**For predictive-preload's `fetchAndExtract`:** Delegate to background via a new helper that sends `requestCompletion` with a "summarize this URL" prompt, since the background can't fetch arbitrary URLs either. Instead, skip raw fetching and have the LLM predict+summarize in one call based on the URL and title alone.

**For web-summaries' `fetchResults`:** Extract search result URLs directly from the search engine DOM (Google/Bing/DuckDuckGo result links are in the page). No fetch needed — the URLs and titles are already in the DOM. Content extraction of each result URL is delegated to the LLM via summarization prompt.

**Alternative considered:** Offscreen document for cross-origin fetching — rejected as over-engineered. The LLM can produce useful summaries from titles and URLs without raw content.

### Decision 3: Predictive-preload pipeline trigger — on page load, one-shot

The prediction pipeline runs once on mount:
1. Extract page context (current URL, title, outgoing links, topics)
2. Call `Predictor.predict(context)` which calls LLM
3. Call `PreSummarizer.preSummarize(predictions)` which calls LLM for summaries
4. Call `controller.show(topPrediction, summary)` to display bubble
5. Wire `renderBubble()` to update DOM

No re-prediction on scroll (spec mentions 50% scroll re-evaluation, but this can be added later as enhancement).

### Decision 4: Auto-interactions button click → full pipeline

When "Draft Reply" button is clicked:
1. Extract thread context from DOM (parent post content, existing comments)
2. Load/refresh tone profile via `ToneProfiler.refresh([])`
3. Call `ReplyGenerator.generate({ threadContext, toneProfile, platform })`
4. Insert generated text into the detected comment input element
5. Show "Regenerate" button that calls `generate()` again

Thread context extraction uses platform-specific selectors:
- GitHub: `.timeline-comment .comment-body` for issue/PR comments, `.js-comment-field` for input
- LinkedIn: `.feed-shared-update-v2__description` for post, `.comments-comment-texteditor` for input

### Decision 5: Intent-labeling goal context — inject user embedding topics into system prompt

Current scoring prompt is bare: `'Score link relevance...'`

Change to include user context from the `getRecommendations` response (which already returns topic-relevant data), or directly request user embedding topics via a new helper. The simplest approach: extract topics from the current page (already done in content-filter's pattern) and inject them:

```typescript
const pageTopics = extractTopicsFromText(document.body.textContent ?? '');
const systemPrompt = `Score each link's relevance to the user's current research interests: ${pageTopics.join(', ')}. Return JSON array [{url, score (0-1), reason}].`;
```

This leverages the same topic extraction used by content-filter. No new infrastructure needed.

### Decision 6: Extraction plans section-config — wire to existing messages

Replace the stub with:
```typescript
case 'extraction-plans':
  return {
    loadPlans: async () => {
      const domains = await send('getWhitelistedDomains');
      const plans = [];
      for (const domain of domains) {
        const plan = await send('getExtractionPlan', { domain });
        if (plan) plans.push({ domain, plan, createdAt: 0 });
      }
      return plans;
    },
    savePlan: async (domain, plan) => {
      await send('generateExtractionPlan', { domain, html: JSON.stringify(plan) });
    },
    deletePlan: async (domain) => {
      // No direct delete message exists; overwrite with empty or skip
    },
  };
```

**Note:** The protocol has `getExtractionPlan` (single domain) but no `getAllExtractionPlans`. We iterate over whitelisted domains. This is acceptable since the whitelist is typically small (<50 domains).

### Decision 7: Breathing light — tab messaging from background

Replace `applyBreathingLight: async () => {}` with:
```typescript
applyBreathingLight: async (tabUrl) => {
  const tabs = await chrome.tabs.query({ url: tabUrl });
  for (const tab of tabs) {
    if (tab.id) {
      await chrome.tabs.sendMessage(tab.id, { type: 'enableBreathingLight' });
    }
  }
}
```

The content script needs a listener for this message that instantiates `BreathingLight` with the configured color. This requires adding a small message listener in the content script bootstrap.

## Risks / Trade-offs

- **[LLM latency in mount()]** → Predictions and summaries are async; UI shows immediately (bubble hidden), then reveals when LLM responds. No blocking of page load.
- **[Cross-origin fetch limitation]** → Cannot fetch external URLs from content scripts. Mitigated by LLM-based summarization from URL/title only, which produces "good enough" predictions without raw content.
- **[Token cost of wiring 3 features]** → Each page load on a whitelisted domain could trigger 3+ LLM calls (predict, summarize, score links). Mitigated by: feature toggles (user disables unused features), confidence thresholds (only summarize >0.6), caching, and token budget tracking in settings.
- **[Thread context extraction fragility]** → Platform DOM selectors for GitHub/LinkedIn may break on UI updates. Mitigated by graceful fallback (empty context → generic reply) and the extraction plan system for future robustness.
- **[Extraction plans iteration over domains]** → Loading plans by iterating whitelisted domains is O(N) storage reads. Acceptable for typical whitelist sizes. A future `getAllExtractionPlans` message could optimize this if needed.
