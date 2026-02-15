## ADDED Requirements

### Requirement: Developer section includes Open Debug Panel button
The Developer section in the settings page SHALL include an "Open Debug Panel" button that opens the debug panel page in a background tab.

#### Scenario: Open Debug Panel button renders
- **WHEN** the Developer section loads
- **THEN** it SHALL display an "Open Debug Panel" button below the debug mode toggle and description

#### Scenario: Clicking Open Debug Panel opens tab
- **WHEN** the user clicks the "Open Debug Panel" button
- **THEN** the system SHALL call `openDebugPanel()` on the developer deps
- **THEN** the debug panel SHALL open in a background tab without stealing focus

#### Scenario: DeveloperDeps includes openDebugPanel
- **WHEN** the `DeveloperDeps` interface is defined
- **THEN** it SHALL include `openDebugPanel: () => Promise<void>` in addition to the existing `getDebugMode` and `setDebugMode` functions

#### Scenario: createSectionDeps wires openDebugPanel to RPC
- **WHEN** `createSectionDeps('developer', send)` is called
- **THEN** the returned deps SHALL include `openDebugPanel` that calls `send('openDebugPanel')`
