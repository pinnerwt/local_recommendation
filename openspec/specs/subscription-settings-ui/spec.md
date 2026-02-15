## ADDED Requirements

### Requirement: Subscription section in settings
The extension settings page SHALL display a "Subscription" section as the first section, above "LLM Configuration".

#### Scenario: Trial active state displayed
- **WHEN** the settings page loads with an active trial subscription
- **THEN** the subscription section SHALL display "Premium Trial" with the number of days remaining
- **THEN** a progress bar SHALL indicate trial progress
- **THEN** an "Upgrade now" button SHALL be visible

#### Scenario: Free tier state displayed
- **WHEN** the settings page loads with a free-tier subscription (trial expired, no subscription)
- **THEN** the subscription section SHALL display "Free Plan"
- **THEN** a list of locked premium features SHALL be shown
- **THEN** an "Upgrade to Premium — $7/month" button SHALL be visible
- **THEN** a "$49/year (save 42%)" option SHALL also be visible

#### Scenario: Premium active state displayed
- **WHEN** the settings page loads with an active premium subscription
- **THEN** the subscription section SHALL display "Premium Plan — Active" with the renewal date
- **THEN** a "Manage Subscription" button SHALL be visible

### Requirement: Upgrade button opens Stripe Checkout
The upgrade button SHALL create a Stripe Checkout session via messaging and open it in a background tab.

#### Scenario: Monthly upgrade flow
- **WHEN** the user clicks the monthly upgrade button
- **THEN** the extension SHALL call `getCheckoutUrl` with `plan: 'monthly'`
- **THEN** the returned URL SHALL be opened via `openBackgroundTab`
- **THEN** the current settings page SHALL NOT lose focus

#### Scenario: Annual upgrade flow
- **WHEN** the user clicks the annual upgrade button
- **THEN** the extension SHALL call `getCheckoutUrl` with `plan: 'annual'`
- **THEN** the returned URL SHALL be opened via `openBackgroundTab`

### Requirement: Manage button opens Stripe billing portal
The manage subscription button SHALL open the Stripe billing portal in a background tab.

#### Scenario: Manage subscription opens portal
- **WHEN** the user clicks "Manage Subscription"
- **THEN** the extension SHALL call `getBillingPortalUrl`
- **THEN** the returned URL SHALL be opened via `openBackgroundTab`
- **THEN** the current settings page SHALL NOT lose focus

### Requirement: Lock icons on premium feature toggles
Premium features on free tier SHALL display a lock icon instead of a functional toggle.

#### Scenario: Free tier shows lock on premium features
- **WHEN** the settings page loads with a free-tier subscription
- **THEN** the feature toggles for discovery-feed, web-summaries, browser-agent, and temporal-routines SHALL display a lock icon instead of a toggle switch

#### Scenario: Clicking locked toggle scrolls to subscription section
- **WHEN** the user clicks a locked premium feature toggle
- **THEN** the page SHALL scroll to the subscription section

#### Scenario: Free features always show functional toggle
- **WHEN** the settings page loads on any subscription tier
- **THEN** predictive-preload, intent-labeling, content-filter, and auto-interactions SHALL always display functional toggle switches

#### Scenario: Premium tier shows functional toggles for all features
- **WHEN** the settings page loads with a premium or trial subscription
- **THEN** all 8 features SHALL display functional toggle switches with no lock icons

### Requirement: Subscription section follows DI pattern
The subscription section SHALL follow the existing `createSectionDeps()` dependency injection pattern used by other settings sections.

#### Scenario: Section registered in SECTION_DEFINITIONS
- **WHEN** the settings page initializes
- **THEN** `SECTION_DEFINITIONS` SHALL include `{ id: 'subscription', title: 'Subscription' }` as the first entry

#### Scenario: Section deps created via createSectionDeps
- **WHEN** `createSectionDeps('subscription', send)` is called
- **THEN** it SHALL return an object with functions for loading subscription status, activating trial, getting checkout URL, and getting billing portal URL — all using the `send` messaging function
