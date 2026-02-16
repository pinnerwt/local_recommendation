## ADDED Requirements

### Requirement: showYellowBadges setting in Settings interface and storage
The `Settings` interface SHALL include a `showYellowBadges: boolean` field (default `false`). The setting SHALL be persisted via WXT storage, exposed through `getSettings`/`updateSettings` RPC handlers, and included in data portability backup/restore.

#### Scenario: Settings interface includes showYellowBadges
- **WHEN** the `Settings` interface is defined in `contracts.ts`
- **THEN** it SHALL include `showYellowBadges: boolean`

#### Scenario: showYellowBadges defaults to false
- **WHEN** a fresh extension installation has no stored value for `showYellowBadges`
- **THEN** `getSettings` SHALL return `showYellowBadges: false`

#### Scenario: getSettings returns showYellowBadges
- **WHEN** the background script handles a `getSettings` message
- **THEN** the response SHALL include the current `showYellowBadges` value

#### Scenario: updateSettings persists showYellowBadges
- **WHEN** the background script handles an `updateSettings` message with `{ showYellowBadges: true }`
- **THEN** the value SHALL be persisted to WXT local storage
- **THEN** subsequent `getSettings` calls SHALL return `showYellowBadges: true`

#### Scenario: showYellowBadges included in data portability
- **WHEN** the user exports their settings via backup
- **THEN** the `showYellowBadges` value SHALL be included in the exported data
- **WHEN** the user imports settings via restore
- **THEN** the `showYellowBadges` value SHALL be restored from the imported data

### Requirement: showYellowBadges toggle in Feature Toggles section
The settings page SHALL display a "Show moderate relevance badges" sub-toggle under the Intent Labeling feature toggle. The sub-toggle SHALL only be visible when the intent-labeling feature is enabled.

#### Scenario: Sub-toggle visible when intent-labeling enabled
- **WHEN** the Feature Toggles section renders
- **WHEN** the intent-labeling feature toggle is enabled
- **THEN** a "Show moderate relevance badges" checkbox SHALL appear below the intent-labeling toggle

#### Scenario: Sub-toggle hidden when intent-labeling disabled
- **WHEN** the Feature Toggles section renders
- **WHEN** the intent-labeling feature toggle is disabled
- **THEN** the "Show moderate relevance badges" checkbox SHALL NOT be visible

#### Scenario: Sub-toggle defaults to unchecked
- **WHEN** the sub-toggle renders for the first time
- **THEN** it SHALL be unchecked (reflecting the `showYellowBadges: false` default)

#### Scenario: Toggling sub-toggle persists setting
- **WHEN** the user checks the "Show moderate relevance badges" checkbox
- **THEN** the system SHALL call `updateSettings({ showYellowBadges: true })`
- **WHEN** the user unchecks it
- **THEN** the system SHALL call `updateSettings({ showYellowBadges: false })`

#### Scenario: createSectionDeps wires showYellowBadges to RPC
- **WHEN** `createSectionDeps('intent-labeling', send)` is called
- **THEN** the returned deps SHALL include `loadShowYellow` that calls `send('getSettings')` and returns `s.showYellowBadges`
- **THEN** the returned deps SHALL include `saveShowYellow` that calls `send('updateSettings', { showYellowBadges: enabled })`
