## MODIFIED Requirements

### Requirement: Cached extraction plan viewer and editor
The settings page SHALL display cached declarative extraction plans with the ability to view, edit, and delete plans per domain. The extraction plans section SHALL load real cached plans from storage via messaging rather than returning empty data.

#### Scenario: Cached plans are listed by domain
- **WHEN** the settings page loads the extraction plans section
- **THEN** it SHALL iterate over whitelisted domains and fetch each domain's cached extraction plan via `getExtractionPlan` messaging
- **THEN** domains with cached plans SHALL be displayed in a list sorted alphabetically

#### Scenario: User edits an extraction plan
- **WHEN** the user clicks "Edit" on a cached plan
- **THEN** a JSON editor SHALL open with the plan's content
- **THEN** the user SHALL be able to modify selectors, transforms, and strip rules
- **THEN** saving SHALL validate the JSON structure before persisting via messaging

#### Scenario: User deletes an extraction plan
- **WHEN** the user clicks "Delete" on a cached plan
- **THEN** the plan SHALL be removed from the cached extraction plan storage
- **THEN** the list SHALL update to reflect the removal
