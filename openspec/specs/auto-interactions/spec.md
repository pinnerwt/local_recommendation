## ADDED Requirements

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

### Requirement: "Suggested Reply" button on social/collaborative pages
The content script SHALL inject a "Suggested Reply" button adjacent to reply/comment input fields on whitelisted social and collaborative platforms.

#### Scenario: Button appears near comment input on supported platforms
- **WHEN** the user is on a whitelisted page with a detected comment/reply input field
- **THEN** a "Suggested Reply" button SHALL appear adjacent to the input field inside the Shadow DOM

#### Scenario: Button does not appear on non-whitelisted domains
- **WHEN** the user is on a non-whitelisted social platform
- **THEN** no "Suggested Reply" button SHALL be injected

### Requirement: One-click comment generation matching user's voice
Clicking the "Suggested Reply" button SHALL generate a context-aware reply that matches the user's tone profile and is relevant to the parent post or conversation thread.

#### Scenario: Generated reply matches tone profile
- **WHEN** the user clicks "Suggested Reply"
- **THEN** the system SHALL extract the parent post/thread context
- **THEN** the LLM SHALL generate a reply using the user's tone profile as a style guide
- **THEN** the generated reply SHALL be inserted into the comment input field as a draft

#### Scenario: User can regenerate or edit before posting
- **WHEN** a reply is generated and inserted
- **THEN** the user SHALL be able to edit the text before posting
- **THEN** a "Regenerate" button SHALL appear to generate an alternative reply

#### Scenario: Generated reply respects content length norms
- **WHEN** the platform has typical reply length conventions (e.g., Twitter ≤280 chars)
- **THEN** the generated reply SHALL respect those constraints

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

#### Scenario: Thread context is extracted from GitHub DOM
- **WHEN** the platform is GitHub
- **THEN** the system SHALL extract text from `.timeline-comment .comment-body` elements as thread context
- **THEN** the detected input element SHALL be the `.js-comment-field` textarea

#### Scenario: Thread context is extracted from LinkedIn DOM
- **WHEN** the platform is LinkedIn
- **THEN** the system SHALL extract text from `.feed-shared-update-v2__description` elements as thread context
- **THEN** the detected input element SHALL be the `.comments-comment-texteditor` element

#### Scenario: Reply prompt uses emotion labels instead of commonPhrases
- **WHEN** a reply is generated using the LLM
- **THEN** the system prompt SHALL include the dominant emotion labels (e.g., "dominant emotions: curiosity, joy")
- **THEN** the system prompt SHALL include formality and sentiment values
- **THEN** the system prompt SHALL NOT reference `commonPhrases`

#### Scenario: Only reply generation uses LLM calls
- **WHEN** the auto-interactions pipeline runs end-to-end
- **THEN** `sendMessage('requestCompletion')` SHALL be called exactly once — for reply text generation
- **THEN** zero LLM calls SHALL be made for tone analysis

#### Scenario: Reply generation failure shows graceful fallback
- **WHEN** the LLM call fails during reply generation
- **THEN** no text SHALL be inserted into the input field
- **THEN** the button SHALL remain functional for retry
