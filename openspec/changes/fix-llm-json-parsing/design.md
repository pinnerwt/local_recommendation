## Context

Four features (`predictive-preload`, `web-summaries`, `auto-interactions`, `intent-labeling`) call `sendMessage('requestCompletion', ...)` and then `JSON.parse(response)` on the raw LLM output. When the LLM wraps its JSON in markdown code fences (`` ```json ... ``` ``), `JSON.parse` throws, the catch block returns a fallback (empty array/default object), and the feature silently produces no output.

The codebase already has a localized fence-stripping pattern in `src/infra/extraction/plan-generator.ts:44` and a precedent for LLM response post-processing utilities in `src/infra/llm/strip-think-tags.ts`. Neither is reusable across features today.

## Goals / Non-Goals

**Goals:**
- Handle both clean JSON and markdown-fenced JSON from any OpenAI-compatible provider
- Provide a single shared utility all features can import
- Follow the existing `strip-think-tags.ts` module pattern (pure function, co-located test, no side effects)
- Zero regressions in existing feature behavior

**Non-Goals:**
- JSON repair (trailing commas, unquoted keys, etc.) — out of scope
- Modifying the LLM client transport layer (`src/infra/llm/client.ts`)
- Changing LLM system prompts to enforce output format
- Handling streaming responses (this utility operates on complete response strings)
- Adding external dependencies (`jsonrepair`, etc.)

## Decisions

### 1. Pure string extraction, not JSON parsing

The utility returns a cleaned `string`, not a parsed object. Callers continue to do their own `JSON.parse()` with their own type validation and error handling.

**Why over alternative (return parsed JSON):**
- Preserves each feature's existing try-catch + fallback pattern — no behavioral change
- Features already validate the parsed shape (e.g., `Array.isArray`, field type checks) — duplicating that in the utility would be redundant
- Matches the `stripThinkTags` precedent: text in → text out

### 2. Single regex with pass-through fallback

```
/```(?:json|JSON)?\s*\n?([\s\S]*?)\n?\s*```/
```

Extraction strategy:
1. Trim input
2. Match the regex — if found, return captured group (trimmed)
3. If no match, return trimmed input as-is

**Why over alternative (replace-based stripping):**
- The `plan-generator.ts` approach (`replace(/^```json?\n?/, '').replace(/\n?```$/, '')`) only works when fences are at the start/end of the string. LLMs often prepend text like "Here is the result:" before the code block.
- A single regex match with a capture group handles text-before-fence and text-after-fence in one pass.
- The consensus pattern across 20+ GitHub repos (google/A2UI, karakeep, antiwork/shortest, Vercel AI SDK) uses this capture-group approach.

### 3. Utility placed in `src/infra/llm/`, not in the LLM client

The utility lives alongside `strip-think-tags.ts` as a peer module. Features import it explicitly at their call site.

**Why over alternative (bake into `OpenAiCompatibleClient.requestCompletion`):**
- Not all LLM consumers want JSON. Some features (web-summaries summarization, browser-agent chat) expect free-form text. Stripping fences globally would corrupt non-JSON responses.
- Explicit import at call site makes the transformation visible and testable per-feature.
- Follows the existing pattern where `stripThinkTags` is also not part of the client.

### 4. Patching at the JSON.parse call site (one-line change per feature)

Each feature's change is minimal: wrap `response` in `extractJsonFromLlm(response)` before `JSON.parse`. No structural refactoring.

**Why over alternative (centralized "requestJsonCompletion" helper):**
- Minimal diff — 1 import + 1 line change per feature
- No new messaging abstractions or wrapper functions
- Each feature retains full control of its error handling and type validation
- Reduces risk of regressions

## Risks / Trade-offs

**[Greedy regex on large responses]** → The `[\s\S]*?` is non-greedy, matching the first closing fence. If an LLM produces multiple code blocks, only the first is extracted. This is acceptable because our prompts request a single JSON output. If multiple-block support is needed later, the regex can be changed to match last or all blocks.

**[Regex doesn't validate JSON correctness]** → The utility strips fences but doesn't guarantee valid JSON. This is intentional — each feature's existing `try-catch` already handles parse failures with appropriate fallbacks.

**[New utility not applied to `plan-generator.ts`]** → The existing fence stripping in `plan-generator.ts:44` could be replaced with this utility for consistency, but it's out of scope for this change to avoid unnecessary churn in unrelated code.
