## Why

LLM responses containing structured JSON are frequently wrapped in markdown code fences (`` ```json ... ``` ``), causing `JSON.parse()` to fail silently across 4 features (predictive-preload, web-summaries, auto-interactions, intent-labeling). Different LLM providers and models vary in whether they wrap JSON output — the extension must handle both formats to remain model-agnostic.

## What Changes

- Add a shared `extractJsonFromLlm` utility that strips markdown code fences from LLM response strings before JSON parsing
- Patch all 4 features that parse JSON from LLM responses to use the shared utility
- Add test coverage for markdown-wrapped response handling in each affected feature

## Capabilities

### New Capabilities
- `llm-response-extraction`: Shared infrastructure for extracting JSON content from LLM responses that may be wrapped in markdown code fences, handling both clean JSON and fenced formats across any OpenAI-compatible provider

### Modified Capabilities
_(None — feature-level requirements do not change. Features already require JSON parsing from LLM responses; this change fixes the implementation to handle real-world response formats.)_

## Impact

- **Code**: `src/infra/llm/` (new utility), `src/features/predictive-preload/index.ts`, `src/features/web-summaries/index.ts`, `src/features/auto-interactions/index.ts`, `src/features/intent-labeling/index.ts`
- **Tests**: New co-located test file for utility, new test cases in each feature's test suite
- **APIs**: No API changes
- **Dependencies**: No new external dependencies — pure regex-based string extraction
