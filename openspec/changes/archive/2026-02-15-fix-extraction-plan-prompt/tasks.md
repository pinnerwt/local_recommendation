## 1. Prompt Enhancement Tests

- [x] 1.1 Write test in `src/infra/extraction/extraction.test.ts` verifying `buildPrompt()` output includes CSS selector format constraint text — the phrase "valid CSS selectors" and examples like `#id`, `.class`, `.parent > .child`
- [x] 1.2 Write test verifying `buildPrompt()` output includes explicit prohibition of HTML elements — the phrase "Do NOT output raw HTML elements or tags"
- [x] 1.3 Write test verifying `buildPrompt()` output includes a few-shot example JSON block containing CSS selectors for a sample domain (e.g., `news.example.com` with selectors like `.story .title`, `#main-content`)
- [x] 1.4 Write test verifying `buildPrompt()` output includes strengthened `primaryLinkSelector` instruction with CSS selector examples (e.g., `.titleline > a`) instead of ambiguous "match \<a\> elements" wording

## 2. Prompt Enhancement Implementation

- [x] 2.1 Update `buildPrompt()` in `src/infra/extraction/plan-generator.ts` — add CSS selector format constraint line after the schema description (line 35)
- [x] 2.2 Update `buildPrompt()` — replace the `primaryLinkSelector` instruction (line 37) with strengthened wording that includes CSS selector examples
- [x] 2.3 Update `buildPrompt()` — add few-shot example block before the HTML section showing a complete valid plan with CSS selectors for `news.example.com`

## 3. Validation Enhancement Tests

- [x] 3.1 Write test in `src/infra/extraction/extraction.test.ts` verifying `validatePlan()` rejects plan where `primaryLinkSelector` starts with `<` (e.g., `<a href="...">`) with error message containing "HTML markup"
- [x] 3.2 Write test verifying `validatePlan()` rejects plan where `contentSelector` starts with `<` (e.g., `<table id="hnmain">`)
- [x] 3.3 Write test verifying `validatePlan()` rejects plan where any item in `stripSelectors` starts with `<` (e.g., `["<table>"]`)
- [x] 3.4 Write test verifying `validatePlan()` rejects plan where any value in `selectors` Record starts with `<`
- [x] 3.5 Write test verifying `validatePlan()` still accepts valid CSS selectors — `.titleline > a`, `#hnmain`, `table#hnmain`, `a[href="..."]`, `.parent > .child`

## 4. Validation Enhancement Implementation

- [x] 4.1 Add exported `looksLikeHtmlTag(value: string): boolean` helper to `src/infra/extraction/plan-generator.ts` — returns `true` if trimmed value starts with `<`
- [x] 4.2 Update `validatePlan()` in `src/infra/extraction/plan-generator.ts` — after existing field checks, validate `primaryLinkSelector` and `contentSelector` with `looksLikeHtmlTag()`
- [x] 4.3 Update `validatePlan()` — iterate `stripSelectors` array and validate each item with `looksLikeHtmlTag()`
- [x] 4.4 Update `validatePlan()` — iterate `selectors` Record values and validate each with `looksLikeHtmlTag()`

## 5. Regression Verification

- [x] 5.1 Run full extraction test suite (`bun test src/infra/extraction/extraction.test.ts`) — all existing tests must pass with updated prompt text and validation
- [x] 5.2 Update the existing prompt assertion test ("prompt includes primaryLinkSelector in schema description", line 391) if it checks exact prompt wording that has changed
