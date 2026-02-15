## Why

The `buildPrompt()` function in `plan-generator.ts` describes all selector fields as generic "string" types and never instructs the LLM to output valid CSS selectors. When the LLM receives 5000 chars of raw HTML, it copies elements verbatim — producing values like `<a href="https://news.ycombinator.com">` and `<table id="hnmain" border="0" ...>` instead of CSS selectors like `a[href="https://news.ycombinator.com"]` and `#hnmain`. The `validatePlan()` function only checks type and presence, so these invalid values pass validation and silently break every downstream `document.querySelector()` call across five features.

## What Changes

- Update the LLM prompt in `buildPrompt()` to explicitly require CSS selector syntax for all selector fields, with examples of correct format and an explicit prohibition against outputting raw HTML elements or tags.
- Add CSS-selector-format validation in `validatePlan()` to reject selector values that look like HTML tags (e.g., strings starting with `<`) before caching.
- Add a few-shot example block to the prompt showing the expected CSS selector format for a sample domain, so the LLM has a concrete reference pattern.

## Capabilities

### New Capabilities

_(none)_

### Modified Capabilities

- `content-extraction`: The plan generator prompt requirement (scenario "Plan generator prompt requests primaryLinkSelector") must additionally require that the prompt explicitly instructs CSS selector format with examples. The plan validation requirement (scenario "Plan validation requires primaryLinkSelector for new plans") must additionally reject selector values that resemble HTML markup. Both changes apply to all selector fields — `primaryLinkSelector`, `contentSelector`, `stripSelectors`, and values in `selectors`.

## Impact

- **`src/infra/extraction/plan-generator.ts`**: `buildPrompt()` prompt text changes, `validatePlan()` gains HTML-tag rejection logic.
- **Cached plans**: Existing cached plans with HTML-tag selectors will fail the new validation if re-validated, but since cached plans bypass validation on read (`cacheGet` returns directly), this is non-breaking. New plans generated after the fix will be correct.
- **Downstream consumers** (no changes, but benefit from fix): `ExtractionPlanInterpreter.execute()`, `extractPrimaryLinks()`, `extraction-plan-visualizer`, `intent-labeling`, `predictive-preload`, `web-summaries` — all use `document.querySelector/querySelectorAll` with plan selectors and currently fail silently when selectors are HTML tags.
- **Tests**: `extraction.test.ts` needs new test cases for HTML-tag rejection in validation, and updated prompt assertions.
