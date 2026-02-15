## ADDED Requirements

### Requirement: Color-coded overlay for ExtractionPlan selectors
The content script SHALL provide a visualizer that highlights DOM elements matching each selector in the current domain's ExtractionPlan. Each plan field SHALL be assigned a distinct color so the user can see exactly what the LLM-generated selectors target.

#### Scenario: Visualizer highlights primaryLinkSelector matches in blue
- **WHEN** the visualizer is active
- **WHEN** the plan has a `primaryLinkSelector`
- **THEN** all elements matching `primaryLinkSelector` SHALL be outlined with a blue (`#3b82f6`) dashed border
- **THEN** each outlined element SHALL display a small floating label reading "primaryLinkSelector"

#### Scenario: Visualizer highlights contentSelector matches in green
- **WHEN** the visualizer is active
- **WHEN** the plan has a `contentSelector`
- **THEN** the element matching `contentSelector` SHALL be outlined with a green (`#22c55e`) dashed border
- **THEN** the outlined element SHALL display a floating label reading "contentSelector"

#### Scenario: Visualizer highlights stripSelectors matches in red
- **WHEN** the visualizer is active
- **WHEN** the plan has `stripSelectors`
- **THEN** all elements matching any `stripSelectors` entry SHALL be outlined with a red (`#ef4444`) dashed border
- **THEN** each outlined element SHALL display a floating label reading "stripSelector"

#### Scenario: Visualizer highlights named selectors in purple
- **WHEN** the visualizer is active
- **WHEN** the plan has named `selectors` entries (e.g., `{ title: '.titleline > a', score: '.score' }`)
- **THEN** elements matching each named selector SHALL be outlined with a purple (`#8b5cf6`) dashed border
- **THEN** each outlined element SHALL display a floating label with the field name (e.g., "title", "score")

#### Scenario: No plan exists for current domain
- **WHEN** the visualizer is activated
- **WHEN** no extraction plan exists for the current domain
- **THEN** the visualizer SHALL display a message indicating no plan is available
- **THEN** the message SHALL suggest generating a plan using the sidebar button

### Requirement: Visualizer activation from sidebar
The sidebar SHALL provide a toggle to activate and deactivate the extraction plan visualizer on the current page. Activation SHALL send a message to the content script to render overlays.

#### Scenario: Sidebar sends activation message to content script
- **WHEN** the user activates the visualizer from the sidebar
- **THEN** the sidebar SHALL send a message to the active tab's content script to enable the visualizer
- **THEN** the content script SHALL read the cached plan for the current domain and render overlays

#### Scenario: Sidebar sends deactivation message
- **WHEN** the user deactivates the visualizer from the sidebar
- **THEN** the sidebar SHALL send a message to the active tab's content script to disable the visualizer
- **THEN** all overlay outlines and labels SHALL be removed from the page

#### Scenario: Visualizer cleans up on navigation
- **WHEN** the user navigates to a different page while the visualizer is active
- **THEN** all overlay outlines and labels SHALL be removed automatically via the feature module's `unmount()`

### Requirement: Overlay styling does not interfere with page content
The visualizer overlays SHALL use non-intrusive styling that does not alter page layout or interfere with user interaction.

#### Scenario: Outlines use CSS outline property
- **WHEN** overlays are rendered
- **THEN** highlighted elements SHALL use `outline: 2px dashed <color>` (not `border`, which affects layout)
- **THEN** the outline SHALL not shift or resize any page elements

#### Scenario: Floating labels are positioned above elements
- **WHEN** a floating label is rendered
- **THEN** it SHALL be absolutely positioned relative to the highlighted element
- **THEN** it SHALL have a high z-index to appear above page content
- **THEN** it SHALL use a small font size (10px) with a semi-transparent background
- **THEN** it SHALL not capture pointer events (pointer-events: none)
