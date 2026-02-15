## Context

The `ExtractionPlanGenerator` in `src/infra/extraction/plan-generator.ts` sends a prompt to the LLM with up to 5000 chars of raw HTML and a JSON schema description. The LLM is expected to return CSS selectors for fields like `primaryLinkSelector`, `contentSelector`, `stripSelectors`, and `selectors`. However, the prompt never specifies CSS selector syntax — it describes selector fields as generic "string" types. The LLM sees raw HTML elements in the input and copies them verbatim (e.g., `<table id="hnmain" ...>` instead of `#hnmain`). The `validatePlan()` function only checks type and presence, so invalid selectors pass validation and get cached.

All changes are scoped to one file: `src/infra/extraction/plan-generator.ts`. No downstream consumer changes.

## Goals / Non-Goals

**Goals:**
- LLM-generated plans consistently contain valid CSS selectors, not HTML tags
- Invalid plans are rejected at validation time before caching
- Existing cached plans are unaffected (validation only runs on newly generated plans)

**Non-Goals:**
- Adding try-catch error handling to downstream consumers (separate concern — defense-in-depth for a future change)
- Migrating or invalidating existing cached plans
- Changing the ExtractionPlan schema or contracts
- Full CSS selector syntax validation (we're catching the observed failure mode, not building a CSS parser)

## Decisions

### D1: Prompt enhancement — explicit CSS selector instruction with few-shot example

**Decision:** Add three things to `buildPrompt()`:

1. **Format constraint** appended to the schema description: `"All selector values MUST be valid CSS selectors (e.g. '#id', '.class', 'tag', 'tag.class', '.parent > .child', 'tag[attr=\"value\"]'). Do NOT output raw HTML elements or tags."`

2. **Strengthen the primaryLinkSelector instruction** (line 37): Replace `"The selector should match <a> elements directly"` with `"The CSS selector should target <a> elements (e.g. '.titleline > a', '.result__a', 'a.story-link')."` — the current wording "match \<a\> elements" is ambiguous (could mean "output the \<a\> element").

3. **Few-shot example** inserted before the HTML block:
```
Example for news.example.com:
{"version":1,"domain":"news.example.com","selectors":{"title":".story .title","score":".story .score"},"transforms":[{"field":"score","op":"extractNumber"}],"contentSelector":"#main-content","stripSelectors":[".nav",".footer",".ads"],"primaryLinkSelector":".story > a.title-link"}
```

**Alternatives considered:**
- Just adding "use CSS selectors" without examples — rejected because LLMs respond much more reliably to concrete examples than abstract instructions.
- Adding multiple few-shot examples — rejected as over-engineering; one example establishes the pattern. The prompt is already size-constrained (competes with the 5000-char HTML block for context).

### D2: Validation — heuristic HTML-tag rejection, not full CSS parsing

**Decision:** Add a `looksLikeHtmlTag(value: string): boolean` helper that returns `true` if the value starts with `<` (after trimming). Apply this check to all selector-valued fields in `validatePlan()`:

- `primaryLinkSelector`
- `contentSelector`
- Each item in `stripSelectors`
- Each value in `selectors` Record

If any selector fails, throw with a descriptive message: `"Invalid extraction plan: selector '<field>' contains HTML markup, expected a CSS selector"`.

**Alternatives considered:**
- Using `document.querySelector()` in a try-catch to validate syntax — rejected because `validatePlan()` runs in the background service worker, which has no page DOM. We'd need to create a detached DOM element, adding unnecessary complexity.
- Regex-based CSS selector validation — rejected as fragile and incomplete. A full CSS selector grammar is complex. The heuristic catches the specific observed failure mode (LLM outputting HTML tags).
- Rejecting selectors containing `>` without `[` — rejected as too aggressive. `>` is a valid CSS combinator (e.g., `.parent > .child`).

### D3: Validation scope — new plans only, cached plans unaffected

**Decision:** Keep the current code path where `cacheGet` returns plans directly without re-validation (line 13-14 of `plan-generator.ts`). The new validation only applies to freshly LLM-generated plans before they're cached. Old cached plans with HTML-tag selectors will continue to be returned as-is — they'll fail at the DOM level (silent fallback) and get regenerated when marked stale.

**Rationale:** Re-validating cached plans would be a breaking change that could disrupt users who have working (if imperfect) cached plans. The natural stale-plan-regeneration flow will eventually replace them.

## Risks / Trade-offs

- **[Risk: Heuristic is too narrow]** The `startsWith('<')` check only catches the specific observed failure (HTML tags). Other invalid CSS selectors (e.g., typos, malformed combinators) would pass. → **Mitigation**: Acceptable. The prompt fix is the primary defense. The validation is a safety net for the most common failure mode. A full CSS parser is not justified for a safety check.
- **[Risk: Few-shot example biases LLM output]** The example domain structure may cause the LLM to mimic the example too closely for structurally different sites. → **Mitigation**: Use a generic example domain (`news.example.com`) with common selector patterns. The HTML input still dominates the LLM's attention for site-specific selectors.
- **[Risk: Prompt size growth]** Adding instruction text and a few-shot example increases prompt token count. → **Mitigation**: The addition is ~100 tokens. The prompt already includes up to 5000 chars of HTML (~1500 tokens). The relative increase is small.
