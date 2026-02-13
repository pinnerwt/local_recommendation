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
