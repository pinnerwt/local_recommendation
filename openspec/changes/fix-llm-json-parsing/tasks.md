## 1. Shared Utility (TDD)

- [x] 1.1 Create `src/infra/llm/extract-json.test.ts` with test cases: clean JSON pass-through, ```json fenced, bare ``` fenced, prose before/after fence, empty string, whitespace-only string
- [x] 1.2 Create `src/infra/llm/extract-json.ts` implementing `extractJsonFromLlm(raw: string): string` using single regex with capture group — make all tests pass

## 2. Feature Integration

- [x] 2.1 Patch `src/features/predictive-preload/index.ts` to call `extractJsonFromLlm()` before `JSON.parse()` at the prediction parsing site
- [x] 2.2 Patch `src/features/web-summaries/index.ts` to call `extractJsonFromLlm()` before `JSON.parse()` at the summary parsing site
- [x] 2.3 Patch `src/features/auto-interactions/index.ts` to call `extractJsonFromLlm()` before `JSON.parse()` at the tone profile parsing site
- [x] 2.4 Patch `src/features/intent-labeling/index.ts` to call `extractJsonFromLlm()` before `JSON.parse()` at the intent label parsing site

## 3. Verification

- [x] 3.1 Run `extract-json.test.ts` — all tests pass
- [x] 3.2 Run full test suite on changed features — no regressions
- [x] 3.3 Run LSP diagnostics on all changed files — no errors
