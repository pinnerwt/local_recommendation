## ADDED Requirements

### Requirement: Mount function wires reply generation pipeline with click handlers
The auto-interactions feature module `mount()` SHALL wire `ToneProfiler` and `ReplyGenerator` to real LLM dependencies and attach click handlers to injected "Draft Reply" buttons.

#### Scenario: ToneProfiler and ReplyGenerator are instantiated on mount
- **WHEN** the auto-interactions feature mounts on a GitHub or LinkedIn page
- **THEN** `mount()` SHALL create a `ToneProfiler` instance with `llmAnalyzeTone` wired to `sendMessage('requestCompletion', ...)` using featureId `'auto-interactions'`
- **THEN** `mount()` SHALL create a `ReplyGenerator` instance with `llmGenerateReply` wired to `sendMessage('requestCompletion', ...)`

#### Scenario: Tone profile storage is wired to chrome.storage via messaging
- **WHEN** `ToneProfiler` is instantiated
- **THEN** `loadProfile` SHALL read the tone profile from `chrome.storage.local` via `sendMessage`
- **THEN** `saveProfile` SHALL persist the updated tone profile to `chrome.storage.local` via `sendMessage`

#### Scenario: Click handler triggers reply generation pipeline
- **WHEN** the user clicks a "Draft Reply" button
- **THEN** the system SHALL extract thread context from the page DOM using platform-specific selectors
- **THEN** the system SHALL call `ToneProfiler.refresh([])` to load the current tone profile
- **THEN** the system SHALL call `ReplyGenerator.generate({ threadContext, toneProfile, platform })`
- **THEN** the generated reply SHALL be inserted into the detected comment input element

#### Scenario: Thread context is extracted from GitHub DOM
- **WHEN** the platform is GitHub
- **THEN** the system SHALL extract text from `.timeline-comment .comment-body` elements as thread context
- **THEN** the detected input element SHALL be the `.js-comment-field` textarea

#### Scenario: Thread context is extracted from LinkedIn DOM
- **WHEN** the platform is LinkedIn
- **THEN** the system SHALL extract text from `.feed-shared-update-v2__description` elements as thread context
- **THEN** the detected input element SHALL be the `.comments-comment-texteditor` element

#### Scenario: Reply generation failure shows graceful fallback
- **WHEN** the LLM call fails during reply generation
- **THEN** no text SHALL be inserted into the input field
- **THEN** the button SHALL remain functional for retry
