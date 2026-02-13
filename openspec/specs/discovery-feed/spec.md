## ADDED Requirements

### Requirement: New Tab override with discovery feed
The extension SHALL override the Chrome New Tab page with a custom discovery feed UI. The feed SHALL display AI-curated content snippets relevant to the user's current research context and interests.

#### Scenario: New Tab shows discovery feed
- **WHEN** the user opens a new tab
- **THEN** the custom New Tab page SHALL display instead of Chrome's default
- **THEN** the feed SHALL load personalized content from the recommendation engine

#### Scenario: Feed loads from cached recommendations
- **WHEN** the New Tab opens and cached recommendations exist (less than 1 hour old)
- **THEN** the feed SHALL display cached content immediately
- **THEN** a background refresh SHALL be triggered for next visit

### Requirement: TikTok-style vertical feed of Micro-Insights
The feed SHALL present content as vertically-scrollable "Micro-Insight" cards — AI-extracted key takeaways from research papers, blog posts, and niche sources.

#### Scenario: Each card shows an extracted insight
- **WHEN** a Micro-Insight card is displayed
- **THEN** it SHALL show: a 2-3 sentence key insight, the source title, source domain, publication date, and a relevance tag

#### Scenario: Vertical scrolling reveals new cards
- **WHEN** the user scrolls down in the feed
- **THEN** new Micro-Insight cards SHALL load progressively (infinite scroll)
- **THEN** each card SHALL animate into view

#### Scenario: Cards link to full source
- **WHEN** the user clicks a Micro-Insight card
- **THEN** the browser SHALL navigate to the full source article in the current tab

### Requirement: Content sourced from diverse knowledge bases
The discovery feed SHALL source content from research papers, technical blogs, niche forums, and other knowledge-dense sources that match the user's embedding.

#### Scenario: Content is diverse across source types
- **WHEN** the feed is assembled
- **THEN** no single source type SHALL occupy more than 40% of the feed
- **THEN** at least 3 distinct source domains SHALL be represented in the first 10 cards

#### Scenario: Feed reflects current research context
- **WHEN** the user has been researching a specific topic in recent sessions
- **THEN** the feed SHALL prioritize Micro-Insights related to that topic
- **THEN** at least 30% of cards SHALL be exploratory (related but not identical topics)

### Requirement: Feed interaction signals feed back to profiling
User interactions with the discovery feed SHALL be reported as browsing signals to the user-profiling system.

#### Scenario: Card click is recorded as positive signal
- **WHEN** the user clicks a Micro-Insight card
- **THEN** a positive engagement signal SHALL be reported for that card's topics

#### Scenario: Scroll-past without interaction is recorded
- **WHEN** the user scrolls past a card without clicking (visible for <1 second)
- **THEN** a neutral/negative signal SHALL be recorded for that card's topics
