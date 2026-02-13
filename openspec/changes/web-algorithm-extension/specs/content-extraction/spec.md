## ADDED Requirements

### Requirement: HTML to Markdown conversion
The content script SHALL convert page HTML to clean Markdown using the turndown library. The conversion SHALL strip scripts, styles, images (unless alt text is meaningful), and navigation elements.

#### Scenario: Page content is converted to Markdown
- **WHEN** a feature requests the page content in Markdown format
- **THEN** the extractor SHALL return a Markdown string with headings, paragraphs, lists, and links preserved
- **THEN** all `<script>`, `<style>`, `<nav>`, `<footer>`, and `<header>` elements SHALL be stripped

#### Scenario: Inline code and code blocks are preserved
- **WHEN** the page contains `<code>` or `<pre>` elements
- **THEN** the Markdown output SHALL preserve them as inline code or fenced code blocks

### Requirement: Semantic truncation for LLM context windows
The extractor SHALL truncate Markdown content to fit within a configurable token budget while preserving semantic coherence — preferring complete paragraphs and sections over mid-sentence cuts.

#### Scenario: Content exceeding token budget is truncated
- **WHEN** the extracted Markdown exceeds the configured token budget (default: 4000 tokens)
- **THEN** the extractor SHALL truncate at a paragraph boundary
- **THEN** the truncated output SHALL include a `[truncated]` marker

#### Scenario: Headings and first paragraphs are prioritized
- **WHEN** truncation is necessary
- **THEN** the extractor SHALL prioritize retaining all headings and the first paragraph of each section

### Requirement: Readability scoring
The extractor SHALL compute a readability score (0-100) for extracted content based on text-to-markup ratio, content density, and structural quality.

#### Scenario: High-quality article scores above 70
- **WHEN** the extractor processes a well-structured article page (clear headings, paragraphs, minimal ads)
- **THEN** the readability score SHALL be above 70

#### Scenario: Low-quality page scores below 30
- **WHEN** the extractor processes a page dominated by navigation, ads, or sparse text
- **THEN** the readability score SHALL be below 30

### Requirement: Declarative extraction plan execution
The content script SHALL include an interpreter that executes cached declarative extraction plans (JSON configs with CSS selectors and transform operations) to extract structured data from pages.

#### Scenario: Interpreter extracts data using CSS selectors
- **WHEN** a cached extraction plan exists for the current domain
- **THEN** the interpreter SHALL query the DOM using the plan's CSS selectors
- **THEN** the interpreter SHALL apply transform operations (extractNumber, extractText, trim, etc.) to the results
- **THEN** the extracted structured data SHALL be returned as a typed object

#### Scenario: Interpreter falls back to generic extraction on plan failure
- **WHEN** a cached extraction plan's selectors match zero elements
- **THEN** the interpreter SHALL fall back to generic HTML-to-Markdown conversion
- **THEN** the system SHALL flag the plan for regeneration

#### Scenario: Strip selectors remove unwanted DOM elements
- **WHEN** the extraction plan includes `stripSelectors`
- **THEN** the interpreter SHALL remove matching elements from the DOM clone before extraction
