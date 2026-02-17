## MODIFIED Requirements

### Requirement: Tone-profiling from user's historical responses
The system SHALL build a tone profile of the user by analyzing their previously written comments, messages, and replies across whitelisted social and collaborative platforms. The profile SHALL capture writing style via a local emotion classifier — formality level, verbosity, sentiment tendency, and 28 emotion label scores. The LLM SHALL NOT be used for tone analysis.

#### Scenario: Tone profile is built from user's past comments
- **WHEN** the user visits a whitelisted social platform (LinkedIn, GitHub, etc.)
- **THEN** the system SHALL identify and collect text the user has authored on that platform
- **THEN** the local tone classifier SHALL extract emotion scores (28 labels) from which formality, verbosity, and sentiment are derived
- **THEN** the system SHALL NOT make any LLM API call for tone analysis

#### Scenario: Tone profile updates incrementally
- **WHEN** the user posts a new comment or reply on a whitelisted platform
- **THEN** the system SHALL incorporate the new text into the tone profile via local classification
- **THEN** recent posts SHALL be weighted more heavily than older ones

### Requirement: Mount function wires reply generation pipeline with click handlers
The auto-interactions feature module `mount()` SHALL wire `ToneProfiler` and `ReplyGenerator` to real dependencies and attach click handlers to injected "Draft Reply" buttons. ToneProfiler SHALL use a local classifier dependency; ReplyGenerator SHALL use an LLM dependency for text generation only.

#### Scenario: ToneProfiler and ReplyGenerator are instantiated on mount
- **WHEN** the auto-interactions feature mounts on a GitHub or LinkedIn page
- **THEN** `mount()` SHALL create a `ToneProfiler` instance with `classifyTone` wired to the local tone classifier via offscreen messaging
- **THEN** `mount()` SHALL create a `ReplyGenerator` instance with `llmGenerateReply` wired to `sendMessage('requestCompletion', ...)`
- **THEN** `ToneProfilerDeps` SHALL NOT include `llmAnalyzeTone`

#### Scenario: Tone profile storage is wired to IndexedDB persistence
- **WHEN** `ToneProfiler` is instantiated
- **THEN** `loadProfile` SHALL read the tone profile from IndexedDB via the tone profile storage module
- **THEN** `saveProfile` SHALL persist the updated tone profile to IndexedDB via the tone profile storage module
- **THEN** `loadProfile` and `saveProfile` SHALL NOT be stubs (no-op functions)

#### Scenario: Click handler triggers reply generation pipeline
- **WHEN** the user clicks a "Draft Reply" button
- **THEN** the system SHALL extract thread context from the page DOM using platform-specific selectors
- **THEN** the system SHALL call `ToneProfiler.refresh([])` to load the current tone profile
- **THEN** the system SHALL call `ReplyGenerator.generate({ threadContext, toneProfile, platform })`
- **THEN** the generated reply SHALL be inserted into the detected comment input element

#### Scenario: Reply prompt uses emotion labels instead of commonPhrases
- **WHEN** a reply is generated using the LLM
- **THEN** the system prompt SHALL include the dominant emotion labels (e.g., "dominant emotions: curiosity, joy")
- **THEN** the system prompt SHALL include formality and sentiment values
- **THEN** the system prompt SHALL NOT reference `commonPhrases`

#### Scenario: Only reply generation uses LLM calls
- **WHEN** the auto-interactions pipeline runs end-to-end
- **THEN** `sendMessage('requestCompletion')` SHALL be called exactly once — for reply text generation
- **THEN** zero LLM calls SHALL be made for tone analysis
