## MODIFIED Requirements

### Requirement: Background service worker registers subscription message handlers
The background service worker SHALL register handlers for the 5 new subscription messages alongside existing handlers.

#### Scenario: Subscription handlers registered at startup
- **WHEN** `registerMessageHandlers()` is called during background worker initialization
- **THEN** handlers for `getSubscriptionStatus`, `activateTrial`, `refreshLicense`, `getCheckoutUrl`, and `getBillingPortalUrl` SHALL be registered

## ADDED Requirements

### Requirement: Extension manifest name is "This Is All You Need"
The extension manifest SHALL declare the extension name as "This Is All You Need" in all user-facing contexts.

#### Scenario: Manifest name field
- **WHEN** `wxt.config.ts` is processed during build
- **THEN** `manifest.name` SHALL be `"This Is All You Need"`

#### Scenario: Popup HTML title
- **WHEN** `src/entrypoints/popup/index.html` is loaded
- **THEN** the `<title>` element SHALL contain `"This Is All You Need"`

#### Scenario: Popup component heading
- **WHEN** the popup `App` component renders
- **THEN** the heading text SHALL be `"This Is All You Need"`

#### Scenario: Options HTML title
- **WHEN** `src/entrypoints/options/index.html` is loaded
- **THEN** the `<title>` element SHALL contain `"This Is All You Need"`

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
