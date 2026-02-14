## ADDED Requirements

### Requirement: Logger factory function creates component-scoped loggers
The `createLogger` factory function SHALL accept a component tag string and return a frozen object with `debug`, `info`, `warn`, and `error` methods. Each method SHALL prepend the component tag, severity level, and timestamp to the log output.

#### Scenario: Creating a logger for a component
- **WHEN** `createLogger('content:bootstrap')` is called
- **THEN** it SHALL return an object with `debug`, `info`, `warn`, and `error` methods
- **THEN** the returned object SHALL be frozen (immutable)

#### Scenario: Logger methods produce structured console output
- **WHEN** `log.info('features activated', { count: 3 })` is called on a logger with tag `content:bootstrap`
- **THEN** `console.log` SHALL be called with a message matching the format `[INFO HH:MM:SS.mmm content:bootstrap] features activated {"count":3}`

#### Scenario: Severity maps to correct console method
- **WHEN** `log.debug(msg)` is called
- **THEN** it SHALL use `console.debug`
- **WHEN** `log.info(msg)` is called
- **THEN** it SHALL use `console.log`
- **WHEN** `log.warn(msg)` is called
- **THEN** it SHALL use `console.warn`
- **WHEN** `log.error(msg)` is called
- **THEN** it SHALL use `console.error`

#### Scenario: Logger accepts optional data parameter
- **WHEN** a logger method is called with a message string and no data argument
- **THEN** it SHALL log the message without trailing data
- **WHEN** a logger method is called with a message string and a data argument (object, Error, or primitive)
- **THEN** it SHALL append the serialized data after the message

#### Scenario: Logger handles Error objects in data parameter
- **WHEN** `log.error('failed', new Error('timeout'))` is called
- **THEN** the output SHALL include the error message and stack trace

### Requirement: Debug mode gates log output at debug, info, and warn levels
The logger SHALL check an in-memory debug mode flag before emitting `debug`, `info`, and `warn` level logs. When debug mode is disabled, these levels SHALL short-circuit immediately. Error-level logs SHALL always emit regardless of debug mode.

#### Scenario: Debug mode disabled suppresses debug/info/warn
- **WHEN** debug mode is disabled (default)
- **WHEN** `log.debug(msg)`, `log.info(msg)`, or `log.warn(msg)` is called
- **THEN** no console output SHALL be produced
- **THEN** the method SHALL return immediately with negligible overhead

#### Scenario: Debug mode enabled allows all levels
- **WHEN** debug mode is enabled
- **WHEN** any logger method is called
- **THEN** the log entry SHALL be emitted to the console

#### Scenario: Error level always emits
- **WHEN** debug mode is disabled
- **WHEN** `log.error(msg)` is called
- **THEN** `console.error` SHALL be called with the formatted message
- **THEN** the entry SHALL also be appended to the session log buffer

### Requirement: Debug mode flag is cached in memory and synchronized via storage watcher
The logger module SHALL read the `local:debugMode` storage item once at initialization and maintain an in-memory boolean. It SHALL register a `storage.watch()` callback to update the flag when the user toggles debug mode in settings.

#### Scenario: Initial state reads from storage
- **WHEN** the logger module initializes
- **THEN** it SHALL read `local:debugMode` and set the in-memory flag accordingly

#### Scenario: Storage change updates in-memory flag
- **WHEN** the user enables debug mode in settings (changing `local:debugMode` from `false` to `true`)
- **THEN** the storage watcher SHALL update the in-memory flag to `true`
- **THEN** subsequent `log.debug()` calls SHALL produce console output without requiring a page reload

### Requirement: Debug mode storage item defined with default false
The storage layer SHALL define a `local:debugMode` item of type `boolean` with a fallback value of `false`. The state store SHALL expose `getDebugMode()` and `setDebugMode()` functions.

#### Scenario: debugMode storage item defined
- **WHEN** the storage module is loaded
- **THEN** `local:debugMode` SHALL be defined via `storage.defineItem<boolean>` with `fallback: false`

#### Scenario: getDebugMode returns current value
- **WHEN** `getDebugMode()` is called
- **THEN** it SHALL return the current value of `local:debugMode`

#### Scenario: setDebugMode persists the value
- **WHEN** `setDebugMode(true)` is called
- **THEN** the `local:debugMode` storage item SHALL be updated to `true`

### Requirement: Session storage ring buffer persists recent log entries
The logger SHALL maintain a ring buffer of the last 500 log entries in `session:debugLogs`. Each entry SHALL include `level`, `component`, `message`, `data` (optional), and `timestamp`. The buffer SHALL use session storage so it auto-clears when the browser closes.

#### Scenario: Log entries appended to ring buffer
- **WHEN** debug mode is enabled and a log method is called
- **THEN** a structured entry SHALL be appended to the `session:debugLogs` array

#### Scenario: Ring buffer caps at 500 entries
- **WHEN** the `session:debugLogs` array contains 500 entries
- **WHEN** a new log entry is appended
- **THEN** the oldest entry SHALL be removed to maintain a maximum of 500 entries

#### Scenario: Error entries always persisted to ring buffer
- **WHEN** debug mode is disabled
- **WHEN** `log.error(msg)` is called
- **THEN** the entry SHALL be appended to the ring buffer (even though debug/info/warn are suppressed)

#### Scenario: Session storage clears on browser close
- **WHEN** the browser session ends
- **THEN** all entries in `session:debugLogs` SHALL be cleared automatically by the browser's session storage lifecycle

### Requirement: Component tag convention follows layer:module pattern
Logger component tags SHALL follow the `layer:module` pattern. Recognized layers are `content`, `bg`, `sidebar`, `feature`, `settings`, and `infra`.

#### Scenario: Content script tags
- **WHEN** loggers are created for content script components
- **THEN** they SHALL use tags `content:bootstrap` and `content:registry`

#### Scenario: Background worker tags
- **WHEN** loggers are created for background service worker components
- **THEN** they SHALL use tags `bg:handlers`, `bg:stream`, `bg:alarms`, or `bg:icons`

#### Scenario: Sidebar tags
- **WHEN** loggers are created for side panel components
- **THEN** they SHALL use tags `sidebar:domain`, `sidebar:chat`, or `sidebar:stream`

#### Scenario: Feature tags
- **WHEN** loggers are created for feature modules
- **THEN** they SHALL use tags prefixed with `feature:` followed by the feature ID (e.g., `feature:predictive-preload`, `feature:web-summaries`)

#### Scenario: Infrastructure tags
- **WHEN** loggers are created for infrastructure modules
- **THEN** they SHALL use tags prefixed with `infra:` (e.g., `infra:llm`, `infra:storage`, `infra:subscription`)
