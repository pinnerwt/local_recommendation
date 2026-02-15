## ADDED Requirements

### Requirement: ExtractionPlan includes primaryLinkSelector field
The `ExtractionPlan` schema SHALL include a `primaryLinkSelector` field — a CSS selector that targets the page's main content links (story links on news aggregators, result links on search engines, post links on forums). The field SHALL be a required string in all newly generated plans.

#### Scenario: New plan includes primaryLinkSelector
- **WHEN** the LLM generates an extraction plan for a domain
- **THEN** the plan SHALL include a `primaryLinkSelector` field of type string
- **THEN** the selector SHALL target `<a>` elements that represent primary content links
- **THEN** the selector SHALL NOT target navigation links, metadata badges, footer links, or site chrome

#### Scenario: primaryLinkSelector matches content links on news aggregator
- **WHEN** a plan is generated for a news aggregator (e.g., `news.ycombinator.com`)
- **THEN** `primaryLinkSelector` SHALL match story title links (e.g., `.titleline > a`)
- **THEN** `primaryLinkSelector` SHALL NOT match navigation links ("new", "past", "comments", "ask", "show", "jobs")
- **THEN** `primaryLinkSelector` SHALL NOT match site badge links (e.g., `from?site=...`)

#### Scenario: primaryLinkSelector matches result links on search engine
- **WHEN** a plan is generated for a search engine (e.g., `www.google.com`)
- **THEN** `primaryLinkSelector` SHALL match search result links
- **THEN** `primaryLinkSelector` SHALL NOT match navigation, pagination, or advertising links

### Requirement: Auto-generation of extraction plans on first whitelisted domain visit
The system SHALL automatically generate an extraction plan when the content script bootstraps on a whitelisted domain that has no cached plan (or has a stale plan missing `primaryLinkSelector`). Generation SHALL be non-blocking — features activate immediately with fallback behavior while the plan generates in the background.

#### Scenario: Plan auto-generated on first visit to whitelisted domain
- **WHEN** the content script bootstraps on a whitelisted domain
- **WHEN** no cached extraction plan exists for that domain
- **THEN** the system SHALL send `generateExtractionPlan` to the background with the domain and the page's HTML
- **THEN** features SHALL activate immediately without waiting for plan generation
- **THEN** the generated plan SHALL be cached for all future visits to that domain

#### Scenario: Stale plan triggers regeneration
- **WHEN** the content script bootstraps on a whitelisted domain
- **WHEN** a cached plan exists but is missing the `primaryLinkSelector` field
- **THEN** the system SHALL treat the plan as stale and trigger regeneration
- **THEN** features SHALL activate with fallback behavior (as if no plan exists) for that page load

#### Scenario: Auto-generation does not block page enhancement
- **WHEN** plan auto-generation is triggered
- **THEN** the content script SHALL NOT wait for the LLM response before activating features
- **THEN** the plan SHALL be available for features on the next page load within the same domain

## MODIFIED Requirements

### Requirement: Declarative extraction plan execution
The content script SHALL include an interpreter that executes cached declarative extraction plans (JSON configs with CSS selectors and transform operations) to extract structured data from pages. The plan generator prompt SHALL explicitly require CSS selector syntax for all selector fields, include a few-shot example demonstrating correct format, and prohibit raw HTML elements or tags. The plan validator SHALL require `primaryLinkSelector` for newly generated plans and SHALL reject any selector field that contains HTML markup.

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

#### Scenario: Plan generator prompt requires CSS selector syntax
- **WHEN** the LLM is prompted to generate an extraction plan
- **THEN** the prompt SHALL include `primaryLinkSelector` in the required schema
- **THEN** the prompt SHALL instruct the LLM to target links a user would click to read content, excluding navigation, metadata, and site chrome
- **THEN** the prompt SHALL explicitly state that all selector values MUST be valid CSS selectors with examples (e.g., `#id`, `.class`, `tag`, `.parent > .child`, `tag[attr="value"]`)
- **THEN** the prompt SHALL explicitly prohibit outputting raw HTML elements or tags as selector values
- **THEN** the prompt SHALL include a few-shot example showing a complete valid extraction plan with CSS selectors for a sample domain

#### Scenario: Plan validation requires primaryLinkSelector for new plans
- **WHEN** a newly generated plan is validated
- **THEN** `primaryLinkSelector` SHALL be required as a non-empty string
- **WHEN** an existing cached plan is loaded
- **THEN** a missing `primaryLinkSelector` SHALL NOT cause a validation error but SHALL mark the plan as stale

#### Scenario: Plan validation rejects HTML markup in selector fields
- **WHEN** a newly generated plan is validated
- **THEN** the validator SHALL check all selector-valued fields: `primaryLinkSelector`, `contentSelector`, each item in `stripSelectors`, and each value in the `selectors` Record
- **THEN** if any selector value starts with `<` (after trimming), the validator SHALL reject the plan with an error identifying the offending field
- **THEN** the error message SHALL indicate that a CSS selector was expected, not HTML markup
