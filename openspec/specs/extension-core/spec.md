## ADDED Requirements

### Requirement: Content script fetches subscription status before feature activation
The content script bootstrap SHALL fetch subscription status via messaging before calling `activateAll()`, and SHALL pass merged toggles that combine user preferences with subscription entitlements.

#### Scenario: Subscription status fetched during bootstrap
- **WHEN** the content script's `bootstrapContentScript()` executes on a whitelisted, non-muted domain
- **THEN** it SHALL call `getSubscriptionStatus` via messaging before calling `registry.activateAll()`
- **THEN** it SHALL call `mergeTogglesWithEntitlements(userToggles, subscriptionStatus)` to produce the final toggle map
- **THEN** it SHALL pass the merged toggles to `registry.activateAll(container, context, mergedToggles)`

#### Scenario: Bootstrap adds getSubscriptionStatus to BootstrapDeps
- **WHEN** the `BootstrapDeps` interface is defined
- **THEN** it SHALL include `getSubscriptionStatus: () => Promise<SubscriptionStatus>`

### Requirement: Background service worker registers subscription message handlers
The background service worker SHALL register handlers for the 5 new subscription messages alongside existing handlers.

#### Scenario: Subscription handlers registered at startup
- **WHEN** `registerMessageHandlers()` is called during background worker initialization
- **THEN** handlers for `getSubscriptionStatus`, `activateTrial`, `refreshLicense`, `getCheckoutUrl`, and `getBillingPortalUrl` SHALL be registered

### Requirement: License refresh alarm in background worker
The background service worker SHALL register a `chrome.alarms` alarm for periodic license refresh.

#### Scenario: Alarm created on install
- **WHEN** `runtime.onInstalled` fires
- **THEN** the background worker SHALL call `chrome.alarms.create('license-refresh', { periodInMinutes: 720 })`

#### Scenario: Alarm handler refreshes license
- **WHEN** the `license-refresh` alarm fires
- **THEN** the background worker SHALL invoke the `refreshLicense` logic to call the backend and update cached status

### Requirement: Checkout completion detection in background worker
The background service worker SHALL monitor tab URLs for Stripe Checkout completion.

#### Scenario: Success URL triggers license refresh
- **WHEN** a tab's URL matches the configured Stripe Checkout success URL pattern
- **THEN** the background worker SHALL trigger an immediate `refreshLicense` call
- **THEN** the cached subscription status SHALL be updated

### Requirement: Extension manifest name is "This Is All You Need"
The extension manifest SHALL declare the extension name as "This Is All You Need" in all user-facing contexts.

#### Scenario: Manifest name field
- **WHEN** `wxt.config.ts` is processed during build
- **THEN** `manifest.name` SHALL be `"This Is All You Need"`

#### Scenario: Options HTML title
- **WHEN** `src/entrypoints/options/index.html` is loaded
- **THEN** the `<title>` element SHALL contain `"This Is All You Need"`

### Requirement: Toolbar icon opens side panel
The extension SHALL open the side panel when the user clicks the toolbar icon, instead of showing a popup.

#### Scenario: Side panel behavior configured on startup
- **WHEN** the background service worker starts
- **THEN** it SHALL call `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`

#### Scenario: Toolbar icon click opens side panel
- **WHEN** the user clicks the extension's toolbar icon
- **THEN** the side panel SHALL open (or gain focus if already open)
- **THEN** no popup SHALL be displayed

### Requirement: Background service worker registers icon toggle
The background service worker SHALL register tab-based icon update listeners but SHALL NOT register an `action.onClicked` listener, since toolbar clicks now open the side panel.

#### Scenario: Icon updates on tab activation
- **WHEN** the user switches to a different tab
- **THEN** the extension icon SHALL update to active or inactive based on the tab's domain whitelist status

#### Scenario: Icon updates on tab URL change
- **WHEN** a tab's URL changes
- **THEN** the extension icon SHALL update to active or inactive based on the new domain's whitelist status

#### Scenario: No action.onClicked listener registered
- **WHEN** `registerIconToggle()` is called
- **THEN** it SHALL NOT register a `chrome.action.onClicked` listener
- **THEN** `handleIconClick` SHALL be removed or unexported

### Requirement: Extension description reflects product identity
The extension manifest SHALL include a description consistent with the landing page branding.

#### Scenario: Manifest description field
- **WHEN** `wxt.config.ts` is processed during build
- **THEN** `manifest.description` SHALL describe the extension as an AI-powered browsing copilot that learns browsing patterns and surfaces relevant content

### Requirement: Notification icon uses brand icon asset
The background service worker SHALL reference the brand icon for notification display.

#### Scenario: Notification iconUrl updated
- **WHEN** `chrome.notifications.create` is called within `defineBackground()`
- **THEN** the `iconUrl` SHALL be `/icons/active-48.png` (not the previous `/icon/48.png`)
