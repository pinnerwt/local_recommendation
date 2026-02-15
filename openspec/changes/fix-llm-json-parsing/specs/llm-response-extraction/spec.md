## ADDED Requirements

### Requirement: Extract JSON from markdown-fenced LLM responses
The system SHALL provide a shared utility function `extractJsonFromLlm(raw: string): string` in `src/infra/llm/` that extracts JSON content from LLM response strings that may be wrapped in markdown code fences. The utility SHALL return the inner content when fences are present, or the original string when no fences are detected.

#### Scenario: Clean JSON passes through unchanged
- **WHEN** `extractJsonFromLlm` receives a string containing valid JSON without code fences
- **THEN** it SHALL return the trimmed input string as-is

#### Scenario: JSON wrapped in triple-backtick json fence is extracted
- **WHEN** `extractJsonFromLlm` receives a string containing JSON wrapped in `` ```json ... ``` ``
- **THEN** it SHALL return only the JSON content inside the fences, trimmed of surrounding whitespace

#### Scenario: JSON wrapped in triple-backtick fence without language tag is extracted
- **WHEN** `extractJsonFromLlm` receives a string containing JSON wrapped in `` ``` ... ``` `` (no language identifier)
- **THEN** it SHALL return only the content inside the fences, trimmed of surrounding whitespace

#### Scenario: Text before or after the code fence is discarded
- **WHEN** `extractJsonFromLlm` receives a string with prose before or after the code fence (e.g., "Here is the result:\n```json\n[...]\n```\n")
- **THEN** it SHALL return only the content inside the fences, discarding surrounding prose

#### Scenario: Empty string returns empty string
- **WHEN** `extractJsonFromLlm` receives an empty string
- **THEN** it SHALL return an empty string

#### Scenario: Whitespace-only string returns empty string
- **WHEN** `extractJsonFromLlm` receives a string containing only whitespace
- **THEN** it SHALL return an empty string after trimming

### Requirement: All JSON-parsing LLM consumers use the extraction utility
Each feature that parses JSON from LLM responses SHALL call `extractJsonFromLlm()` on the raw response string before passing it to `JSON.parse()`. This ensures model-agnostic handling regardless of whether the LLM provider wraps JSON in code fences.

#### Scenario: Predictive preload parses markdown-fenced prediction JSON
- **WHEN** the predictive-preload feature receives a prediction response wrapped in markdown code fences
- **THEN** it SHALL extract the JSON content using `extractJsonFromLlm` before parsing
- **THEN** it SHALL produce predictions identical to those from a clean JSON response

#### Scenario: Web summaries parses markdown-fenced summary JSON
- **WHEN** the web-summaries feature receives a summary response wrapped in markdown code fences
- **THEN** it SHALL extract the JSON content using `extractJsonFromLlm` before parsing
- **THEN** it SHALL produce a summary identical to one from a clean JSON response

#### Scenario: Auto interactions parses markdown-fenced tone profile JSON
- **WHEN** the auto-interactions feature receives a tone profile response wrapped in markdown code fences
- **THEN** it SHALL extract the JSON content using `extractJsonFromLlm` before parsing
- **THEN** it SHALL produce a tone profile identical to one from a clean JSON response

#### Scenario: Intent labeling parses markdown-fenced intent label JSON
- **WHEN** the intent-labeling feature receives intent labels wrapped in markdown code fences
- **THEN** it SHALL extract the JSON content using `extractJsonFromLlm` before parsing
- **THEN** it SHALL produce intent labels identical to those from a clean JSON response
