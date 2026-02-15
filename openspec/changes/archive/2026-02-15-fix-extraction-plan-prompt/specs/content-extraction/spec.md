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
