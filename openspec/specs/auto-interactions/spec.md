## ADDED Requirements

### Requirement: Tone-profiling from user's historical responses
The system SHALL build a tone profile of the user by analyzing their previously written comments, messages, and replies across whitelisted social and collaborative platforms. The profile SHALL capture writing style, formality level, typical length, and vocabulary patterns.

#### Scenario: Tone profile is built from user's past comments
- **WHEN** the user visits a whitelisted social platform (LinkedIn, GitHub, etc.)
- **THEN** the system SHALL identify and collect text the user has authored on that platform
- **THEN** the LLM SHALL extract tone characteristics: formality (formal/casual), verbosity (concise/detailed), sentiment tendency, and common phrases

#### Scenario: Tone profile updates incrementally
- **WHEN** the user posts a new comment or reply on a whitelisted platform
- **THEN** the system SHALL incorporate the new text into the tone profile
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
