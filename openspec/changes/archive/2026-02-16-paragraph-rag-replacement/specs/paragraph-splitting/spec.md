## ADDED Requirements

### Requirement: HTML-aware paragraph extraction from DOM
The system SHALL extract paragraph-level text chunks from a DOM element by querying block-level elements (`p, li, blockquote, h1, h2, h3, h4, h5, h6, td, figcaption, pre, details > summary`). The function SHALL accept dependency-injected DOM access following the codebase's `Deps` interface pattern. The module SHALL perform text splitting only — no embedding, scoring, or stopword filtering.

#### Scenario: Paragraphs extracted from block-level elements
- **WHEN** `splitIntoParagraphs(deps)` is called
- **WHEN** the content element contains `<p>`, `<li>`, and `<h2>` elements
- **THEN** the function SHALL return an array of trimmed `textContent` strings from each matched element
- **THEN** the array SHALL contain one entry per matched block-level element

#### Scenario: Content scoped to ExtractionPlan contentSelector
- **WHEN** `deps.getContentElement()` returns an element scoped by the domain's `contentSelector`
- **THEN** the function SHALL query block-level elements only within that scoped element
- **THEN** elements outside the content scope SHALL NOT appear in results

#### Scenario: Strip selectors remove unwanted elements before splitting
- **WHEN** `deps.getStripSelectors()` returns CSS selectors (e.g., `['nav', '.sidebar', '.ad']`)
- **THEN** the function SHALL clone the content element and remove all elements matching strip selectors before querying
- **THEN** text from stripped elements SHALL NOT appear in any returned paragraph

#### Scenario: Fallback when no content element available
- **WHEN** `deps.getContentElement()` returns `null`
- **THEN** the function SHALL return an empty array `[]`

### Requirement: Paragraph length filtering
The system SHALL filter out paragraphs that are too short to be meaningful and truncate paragraphs that exceed the embedding model's input capacity.

#### Scenario: Short paragraphs filtered out
- **WHEN** a matched element's `textContent` (after trimming) is shorter than `MIN_PARAGRAPH_LENGTH` (50 characters)
- **THEN** that element SHALL be excluded from the results
- **THEN** navigation fragments, button labels, and empty elements SHALL not appear in output

#### Scenario: Long paragraphs truncated
- **WHEN** a matched element's `textContent` exceeds `MAX_PARAGRAPH_LENGTH` (1500 characters)
- **THEN** the text SHALL be truncated to 1500 characters
- **THEN** the truncated text SHALL still be included in results

#### Scenario: Empty input returns empty array
- **WHEN** the content element has no matching block-level elements
- **WHEN** the element's `textContent` is also empty or contains only whitespace
- **THEN** the function SHALL return an empty array `[]`

### Requirement: Paragraph count capping with content-priority sorting
The system SHALL return at most `MAX_PARAGRAPHS` (15) paragraphs, prioritizing paragraphs with more substantial content by sorting by length descending before capping.

#### Scenario: Paragraphs capped at MAX_PARAGRAPHS
- **WHEN** DOM traversal yields more than 15 qualifying paragraphs
- **THEN** the function SHALL return at most 15 paragraphs
- **THEN** the returned paragraphs SHALL be the 15 longest (by character count)

#### Scenario: Few paragraphs returned as-is
- **WHEN** DOM traversal yields 5 qualifying paragraphs
- **THEN** all 5 SHALL be returned
- **THEN** no padding or placeholder entries SHALL be added

### Requirement: Double-newline fallback for non-structured pages
The system SHALL fall back to splitting `textContent` on double-newline (`\n\n`) boundaries when DOM traversal yields zero qualifying paragraphs. The same length filtering and capping constraints SHALL apply to fallback results.

#### Scenario: Fallback to textContent splitting
- **WHEN** `querySelectorAll` on block-level elements yields zero elements (or all elements are below `MIN_PARAGRAPH_LENGTH`)
- **WHEN** the content element's `textContent` is non-empty
- **THEN** the function SHALL split `textContent` on `\n\n` boundaries
- **THEN** the same `MIN_PARAGRAPH_LENGTH`, `MAX_PARAGRAPH_LENGTH`, and `MAX_PARAGRAPHS` constraints SHALL apply to the split results

#### Scenario: Fallback also yields nothing
- **WHEN** DOM traversal yields zero qualifying paragraphs
- **WHEN** `textContent` split on `\n\n` also yields zero qualifying chunks
- **THEN** the function SHALL return an empty array `[]`

### Requirement: Exported constants for consumer reference
The module SHALL export named constants so consumers can reference the same limits without magic numbers.

#### Scenario: Constants exported with correct values
- **WHEN** a consumer imports from the paragraph-splitter module
- **THEN** `MAX_PARAGRAPHS` SHALL equal 15
- **THEN** `MIN_PARAGRAPH_LENGTH` SHALL equal 50
- **THEN** `MAX_PARAGRAPH_LENGTH` SHALL equal 1500
