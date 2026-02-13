## ADDED Requirements

### Requirement: FAQ accordion buttons render with transparent background
The `.question` button elements in the FAQ accordion SHALL have browser default styling fully reset so that the button background is transparent and text color is inherited from the page theme.

#### Scenario: Question text is readable on dark background
- **WHEN** a user views the FAQ page
- **THEN** all question button text (`--color-text: #f0f0f5`) SHALL be visible against the page background (`--color-bg: #0a0a0f`) with no browser-default button background interfering

#### Scenario: Button reset does not break layout
- **WHEN** the button reset properties are applied to `.question`
- **THEN** the accordion layout (flex row, space-between alignment, full-width click target) SHALL remain unchanged
