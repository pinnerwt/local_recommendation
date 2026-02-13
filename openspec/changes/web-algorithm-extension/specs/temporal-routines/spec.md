## ADDED Requirements

### Requirement: Time-of-day and day-of-week pattern learning
The system SHALL analyze the user's browsing history to identify recurring patterns correlated with time-of-day and day-of-week, building a model of the user's typical browsing routines.

#### Scenario: System identifies recurring time-based patterns
- **WHEN** the system detects that the user visits similar types of content at similar times on similar days (≥5 occurrences with ≥0.7 confidence)
- **THEN** the system SHALL create a temporal routine entry with: time slot, applicable days, associated topics, and confidence score

#### Scenario: Patterns update as behavior changes
- **WHEN** the user's behavior shifts (e.g., stops reading news in the morning)
- **THEN** the associated temporal routine's confidence SHALL decay over 2 weeks
- **THEN** routines with confidence below 0.3 SHALL be removed

### Requirement: Workspace preparation automation
The system SHALL pre-open tabs at predicted times based on learned temporal routines, preparing the user's workspace before they begin their routine.

#### Scenario: Tabs pre-open before routine time
- **WHEN** a temporal routine with confidence >0.8 is 5 minutes from its time slot
- **THEN** the system SHALL open predicted tabs in the background
- **THEN** the tabs SHALL be pre-loaded with content summaries via predictive-preload

#### Scenario: Pre-opened tabs are marked with breathing light
- **WHEN** tabs are opened by workspace preparation
- **THEN** the tabs SHALL display the breathing light effect to distinguish them from user-opened tabs

#### Scenario: Workspace preparation respects mute state
- **WHEN** the extension is muted
- **THEN** no workspace preparation actions SHALL execute

### Requirement: Digital concierge notification prompts
The system SHALL send browser notifications at key moments to assist the user's routine — reminders, suggestions, and context transitions.

#### Scenario: Morning briefing notification
- **WHEN** a morning routine is detected and the time slot begins
- **THEN** the system SHALL send a notification: "Your morning briefing is ready" with a click action that opens the discovery feed

#### Scenario: Context-switch suggestion
- **WHEN** the user has been on a distraction-scored domain for >15 minutes during a detected work routine
- **THEN** the system SHALL send a gentle notification suggesting they return to their work context

#### Scenario: Notifications can be disabled per routine
- **WHEN** the user disables notifications for a specific temporal routine in settings
- **THEN** no notifications SHALL be sent for that routine
- **THEN** workspace preparation (tab pre-opening) SHALL still function if enabled
