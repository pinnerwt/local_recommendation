## ADDED Requirements

### Requirement: Debug panel is a WXT unlisted page
The debug panel SHALL be a WXT unlisted page at `src/entrypoints/debug-panel/` following the settings page pattern (`index.html`, `main.tsx`, `App.tsx`). It SHALL be accessible via `chrome.runtime.getURL('/debug-panel.html')`.

#### Scenario: Debug panel page loads
- **WHEN** a browser tab navigates to the debug panel URL
- **THEN** the page SHALL render a React application mounted on a `#root` element
- **THEN** the page title SHALL be "This Is All You Need Debug Panel"

#### Scenario: Debug panel uses RPC for data
- **WHEN** the debug panel loads
- **THEN** it SHALL fetch all data through background RPC handlers (not direct storage reads)

### Requirement: Debug panel log viewer displays entries from ring buffer
The debug panel SHALL include a Log Viewer tab that reads from `session:debugLogs` and displays log entries with filtering by level and component.

#### Scenario: Log viewer displays all entries
- **WHEN** the Log Viewer tab is active and the user clicks "Refresh"
- **THEN** the panel SHALL read `session:debugLogs` via the `getDebugLogs` RPC handler
- **THEN** it SHALL display entries in reverse chronological order (newest first)
- **THEN** each entry SHALL show the level, timestamp, component tag, message, and data (if present)

#### Scenario: Filter by log level
- **WHEN** the user selects a level filter (e.g., "error")
- **THEN** only entries matching that level SHALL be displayed
- **THEN** the filter SHALL support values: "all", "debug", "info", "warn", "error"

#### Scenario: Filter by component
- **WHEN** the user enters a component filter string (e.g., "bg:")
- **THEN** only entries whose component tag contains the filter string SHALL be displayed

#### Scenario: Combined filters
- **WHEN** both a level filter and component filter are active
- **THEN** only entries matching BOTH filters SHALL be displayed

#### Scenario: Empty log buffer
- **WHEN** `session:debugLogs` is empty
- **THEN** the log viewer SHALL display a message: "No log entries. Enable debug mode in Settings to start logging."

### Requirement: Debug panel active features display
The debug panel SHALL include an Active Features tab showing the current state of all 8 feature toggles, subscription tier, and gating status.

#### Scenario: Active features loaded via getDebugState
- **WHEN** the Active Features tab is active and the user clicks "Refresh"
- **THEN** the panel SHALL call the `getDebugState` RPC handler
- **THEN** it SHALL display each feature with its enabled/disabled state and whether it is gated by subscription tier

#### Scenario: Feature gating indicated
- **WHEN** a feature is gated (locked by subscription tier)
- **THEN** it SHALL display a "Gated" indicator alongside the feature name
- **THEN** the subscription tier SHALL be displayed at the top of the tab

#### Scenario: LLM configuration status shown
- **WHEN** the Active Features tab renders
- **THEN** it SHALL display whether the LLM provider is configured (URL, API key, and model all non-empty)

#### Scenario: Domain filter summary shown
- **WHEN** the Active Features tab renders
- **THEN** it SHALL display the current filter mode (whitelist or blacklist) and the count of domains in the active list

### Requirement: Debug panel storage inspector
The debug panel SHALL include a Storage Inspector tab that displays the current values of all local and session storage items.

#### Scenario: Storage inspector loads all keys
- **WHEN** the Storage Inspector tab is active and the user clicks "Refresh"
- **THEN** the panel SHALL read all local storage keys and all session storage keys
- **THEN** it SHALL display each key with its current value formatted as JSON

#### Scenario: Storage values are read-only
- **WHEN** the Storage Inspector displays a value
- **THEN** the value SHALL be read-only (no editing capability)

#### Scenario: Large values are truncated
- **WHEN** a storage value serialized as JSON exceeds 1000 characters
- **THEN** the display SHALL truncate it with an expandable "Show full value" toggle

### Requirement: Debug panel LLM history viewer
The debug panel SHALL include an LLM History tab that displays recent LLM request/response pairs from `session:llmHistory`.

#### Scenario: LLM history loaded
- **WHEN** the LLM History tab is active and the user clicks "Refresh"
- **THEN** the panel SHALL call the `getLlmHistory` RPC handler
- **THEN** it SHALL display entries in reverse chronological order (newest first)

#### Scenario: LLM history entry details
- **WHEN** an LLM history entry is displayed
- **THEN** it SHALL show: feature ID, model name, duration (ms), input tokens, output tokens, timestamp, and retry count
- **THEN** it SHALL show the truncated request messages and truncated response text

#### Scenario: Failed LLM call shown with error
- **WHEN** an LLM history entry has a non-null `error` field
- **THEN** it SHALL display the error message with a visual error indicator
- **THEN** the retry count SHALL indicate how many attempts were made before failure

#### Scenario: Empty LLM history
- **WHEN** `session:llmHistory` is empty
- **THEN** the LLM History tab SHALL display: "No LLM calls recorded this session."

### Requirement: Debug panel performance metrics viewer
The debug panel SHALL include a Performance tab that displays operation timing records from `session:performanceMetrics`.

#### Scenario: Performance metrics loaded
- **WHEN** the Performance tab is active and the user clicks "Refresh"
- **THEN** the panel SHALL call the `getPerformanceMetrics` RPC handler
- **THEN** it SHALL display entries in reverse chronological order (newest first)

#### Scenario: Performance entry details
- **WHEN** a performance metric entry is displayed
- **THEN** it SHALL show: operation name, duration (ms), timestamp, and metadata (if present)

#### Scenario: Performance summary statistics
- **WHEN** the Performance tab renders with entries
- **THEN** it SHALL display summary statistics grouped by operation name: count, average duration, min, max

#### Scenario: Empty performance metrics
- **WHEN** `session:performanceMetrics` is empty
- **THEN** the Performance tab SHALL display: "No performance metrics recorded this session."

### Requirement: getDebugState RPC handler aggregates runtime state
The background service worker SHALL register a `getDebugState` RPC handler that returns an aggregated view of the extension's runtime state.

#### Scenario: getDebugState returns feature states
- **WHEN** the `getDebugState` handler is called
- **THEN** it SHALL return a `features` record mapping each feature ID to `{ enabled: boolean; gated: boolean }`
- **THEN** `enabled` SHALL reflect the current value from `local:featureToggles`
- **THEN** `gated` SHALL be `true` if the feature is premium and the subscription tier does not grant access

#### Scenario: getDebugState returns LLM config status
- **WHEN** the `getDebugState` handler is called
- **THEN** it SHALL return `llmConfigured: true` if `local:llmConfig` has non-empty URL, API key, and model
- **THEN** it SHALL return `llmConfigured: false` otherwise

#### Scenario: getDebugState returns domain filter info
- **WHEN** the `getDebugState` handler is called
- **THEN** it SHALL return the current `filterMode` ("whitelist" or "blacklist") and `domainCount` (number of domains in the active list)

#### Scenario: getDebugState returns subscription tier
- **WHEN** the `getDebugState` handler is called
- **THEN** it SHALL return the `subscriptionTier` string from the cached subscription status

### Requirement: getLlmHistory RPC handler returns recent LLM call records
The background service worker SHALL register a `getLlmHistory` RPC handler that returns entries from `session:llmHistory`.

#### Scenario: getLlmHistory returns entries
- **WHEN** `getLlmHistory` is called with `{ limit: 50 }`
- **THEN** it SHALL return the most recent 50 entries from `session:llmHistory` in reverse chronological order

#### Scenario: getLlmHistory with no limit returns all
- **WHEN** `getLlmHistory` is called without a `limit` parameter
- **THEN** it SHALL return all entries from `session:llmHistory`

### Requirement: getPerformanceMetrics RPC handler returns timing records
The background service worker SHALL register a `getPerformanceMetrics` RPC handler that returns entries from `session:performanceMetrics`.

#### Scenario: getPerformanceMetrics returns entries
- **WHEN** `getPerformanceMetrics` is called with `{ limit: 100 }`
- **THEN** it SHALL return the most recent 100 entries from `session:performanceMetrics` in reverse chronological order

#### Scenario: getPerformanceMetrics with no limit returns all
- **WHEN** `getPerformanceMetrics` is called without a `limit` parameter
- **THEN** it SHALL return all entries from `session:performanceMetrics`

### Requirement: getDebugLogs RPC handler returns log entries
The background service worker SHALL register a `getDebugLogs` RPC handler that returns entries from `session:debugLogs`.

#### Scenario: getDebugLogs returns entries
- **WHEN** `getDebugLogs` is called
- **THEN** it SHALL return all entries from `session:debugLogs`

### Requirement: openDebugPanel RPC handler opens or focuses the debug panel tab
The background service worker SHALL register an `openDebugPanel` RPC handler that opens the debug panel page in a background tab, or focuses an existing tab if already open.

#### Scenario: Debug panel tab opened
- **WHEN** `openDebugPanel` is called and no debug panel tab is open
- **THEN** it SHALL call `chrome.tabs.create` with `{ url: chrome.runtime.getURL('/debug-panel.html'), active: false }`

#### Scenario: Existing debug panel tab focused
- **WHEN** `openDebugPanel` is called and a tab with the debug panel URL already exists
- **THEN** it SHALL focus the existing tab via `chrome.tabs.update(existingTabId, { active: true })`
