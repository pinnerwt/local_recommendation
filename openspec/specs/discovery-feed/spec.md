## MODIFIED Requirements

### Requirement: TikTok-style vertical feed of Micro-Insights
The feed SHALL present content as vertically-scrollable "Micro-Insight" cards — AI-extracted key takeaways from research papers, blog posts, and niche sources.

#### Scenario: Each card shows an extracted insight
- **WHEN** a Micro-Insight card is displayed
- **THEN** it SHALL show: a 2-3 sentence key insight, the source title, source domain, publication date, and a relevance tag

#### Scenario: Vertical scrolling reveals new cards
- **WHEN** the user scrolls down in the feed
- **THEN** new Micro-Insight cards SHALL load progressively (infinite scroll)
- **THEN** each card SHALL animate into view

#### Scenario: Cards open full source in a background tab
- **WHEN** the user clicks a Micro-Insight card
- **THEN** the system SHALL call `sendMessage('openBackgroundTab', { url })` with the card's source URL
- **THEN** the source article SHALL open in a new tab with `active: false`
- **THEN** the discovery feed SHALL remain visible and focused so the user can continue browsing

## ADDED Requirements

### Requirement: Discovery feed feature module lifecycle
The discovery-feed feature module SHALL implement proper mount/unmount lifecycle methods with state tracking, integrating with the feature registry so the feature toggle can enable/disable it.

#### Scenario: Feature module tracks mounted state
- **WHEN** the feature registry calls `mount()` on the discovery-feed module
- **THEN** the module SHALL set an internal `mounted` flag to `true`
- **THEN** the module SHALL dispatch a `discovery-feed:mount` custom event on the container

#### Scenario: Feature module cleans up on unmount
- **WHEN** the feature registry calls `unmount()` on the discovery-feed module
- **THEN** the module SHALL set the `mounted` flag to `false`
- **THEN** the module SHALL dispatch a `discovery-feed:unmount` custom event on the document
- **THEN** subsequent `mount()` calls SHALL be able to re-activate the module

#### Scenario: Double mount is idempotent
- **WHEN** `mount()` is called while the module is already mounted
- **THEN** the module SHALL not dispatch a duplicate mount event
- **THEN** the mounted state SHALL remain unchanged

#### Scenario: Unmount on non-mounted module is safe
- **WHEN** `unmount()` is called while the module is not mounted
- **THEN** no event SHALL be dispatched
- **THEN** no error SHALL be thrown
