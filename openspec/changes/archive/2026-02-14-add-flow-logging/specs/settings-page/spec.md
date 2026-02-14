## ADDED Requirements

### Requirement: Developer section with debug mode toggle
The settings page SHALL include a "Developer" section that contains a toggle for enabling and disabling debug mode. This section SHALL appear as the last section in `SECTION_DEFINITIONS`.

#### Scenario: Developer section appears in settings page
- **WHEN** the settings page loads
- **THEN** a "Developer" section SHALL be visible as the last section

#### Scenario: SectionId type includes developer
- **WHEN** the `SectionId` type is defined
- **THEN** it SHALL include `'developer'` as a valid value

#### Scenario: SECTION_DEFINITIONS includes Developer entry
- **WHEN** the `SECTION_DEFINITIONS` array is defined
- **THEN** it SHALL contain an entry with `id: 'developer'` and `title: 'Developer'`
- **THEN** this entry SHALL be the last item in the array

#### Scenario: Debug mode toggle renders with current state
- **WHEN** the Developer section loads
- **THEN** it SHALL display a labeled toggle switch for "Debug Mode"
- **THEN** the toggle SHALL reflect the current value of `local:debugMode` (default: off)

#### Scenario: Enabling debug mode updates storage
- **WHEN** the user toggles debug mode on
- **THEN** the system SHALL call `setDebugMode(true)`
- **THEN** the toggle SHALL visually reflect the enabled state

#### Scenario: Disabling debug mode updates storage
- **WHEN** the user toggles debug mode off
- **THEN** the system SHALL call `setDebugMode(false)`
- **THEN** the toggle SHALL visually reflect the disabled state

#### Scenario: Debug mode description text
- **WHEN** the Developer section renders
- **THEN** it SHALL display descriptive text below the toggle explaining that debug mode enables detailed logging to the browser console for troubleshooting

#### Scenario: SectionDepsMap includes developer with debug mode operations
- **WHEN** the `SectionDepsMap` type is defined
- **THEN** it SHALL include a `'developer'` key with a deps type providing `getDebugMode` and `setDebugMode` functions
