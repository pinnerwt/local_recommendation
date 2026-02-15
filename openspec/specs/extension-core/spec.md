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
- **THEN** the extension icon SHALL update to active or inactive based on the tab's domain activation status (respecting the current filter mode)

#### Scenario: Icon updates on tab URL change
- **WHEN** a tab's URL changes
- **THEN** the extension icon SHALL update to active or inactive based on the new domain's activation status (respecting the current filter mode)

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

### Requirement: Domain state includes failure reason
The `DomainState` type SHALL include a `reason` field that distinguishes why `domain` is null, enabling the UI to render contextual feedback instead of silently hiding.

#### Scenario: Unsupported protocol detected
- **WHEN** `loadDomainState()` resolves the active tab URL with a non-http/https protocol (e.g., `chrome://`, `file://`, `about:`)
- **THEN** it SHALL return `domain: null` with `reason: 'unsupported-page'`

#### Scenario: No active tab available
- **WHEN** `loadDomainState()` receives an empty tab array or a tab without a URL
- **THEN** it SHALL return `domain: null` with `reason: 'no-tab'`

#### Scenario: Messaging or runtime error during resolution
- **WHEN** `loadDomainState()` catches an exception from `isDomainWhitelisted` or `isDomainMuted` message calls
- **THEN** it SHALL return `domain: null` with `reason: 'error'`

#### Scenario: Domain resolved successfully
- **WHEN** `loadDomainState()` successfully resolves the active tab hostname and queries domain activation and mute status
- **THEN** it SHALL return the resolved `domain` with `reason: null`
- **THEN** `whitelisted` SHALL reflect whether the domain is active under the current filter mode (true in whitelist mode if whitelisted, true in blacklist mode if not blacklisted)

### Requirement: Side panel domain strip always renders when side panel is open
The side panel SHALL always display the domain strip area below the header, regardless of whether domain resolution succeeded or failed. The strip content SHALL vary based on domain state.

#### Scenario: Domain resolved — show domain name and toggle button
- **WHEN** `domainState.domain` is a non-null hostname and `domainState.loading` is false
- **THEN** the domain strip SHALL display the hostname and an Enable/Disable toggle button
- **THEN** the Enable button SHALL have a green background (`#22c55e`) and the Disable button SHALL have a red background (`#ef4444`)

#### Scenario: Unsupported page — show informative notice
- **WHEN** `domainState.domain` is null and `domainState.reason` is `'unsupported-page'`
- **THEN** the domain strip SHALL display a notice indicating the current page is not supported (e.g., "Not available on this page")
- **THEN** the strip SHALL NOT display the Enable/Disable button

#### Scenario: Error during resolution — show retry option
- **WHEN** `domainState.domain` is null and `domainState.reason` is `'error'`
- **THEN** the domain strip SHALL display an error notice with a retry button
- **THEN** clicking the retry button SHALL call `refreshDomainState()` again

#### Scenario: Loading state — show loading indicator
- **WHEN** `domainState.loading` is true
- **THEN** the domain strip SHALL display a loading indicator
- **THEN** the strip SHALL NOT display the Enable/Disable button or any error state

#### Scenario: No tab detected — show informative notice
- **WHEN** `domainState.domain` is null and `domainState.reason` is `'no-tab'`
- **THEN** the domain strip SHALL display a notice indicating no active tab was detected
- **THEN** the strip SHALL NOT display the Enable/Disable button

### Requirement: Side panel refreshes domain state on tab switch
The side panel SHALL listen for tab activation events and refresh domain state when the user switches to a different tab, ensuring the domain strip reflects the currently active tab.

#### Scenario: Tab activated triggers domain refresh
- **WHEN** the user switches to a different browser tab while the side panel is open
- **THEN** the side panel SHALL call `refreshDomainState()` to update the domain strip

#### Scenario: Tab URL changes trigger domain refresh
- **WHEN** the active tab navigates to a new URL while the side panel is open
- **THEN** the side panel SHALL call `refreshDomainState()` to update the domain strip

#### Scenario: Cleanup on unmount
- **WHEN** the side panel component unmounts
- **THEN** all tab event listeners SHALL be removed to prevent memory leaks

### Requirement: Content script bootstrap logs state transitions at each stage
The content script's `bootstrapContentScript()` function SHALL log an info-level entry at each stage of the bootstrap flow, using the `content:bootstrap` component tag.

#### Scenario: Domain whitelist check logged
- **WHEN** `bootstrapContentScript()` checks whether the domain is whitelisted
- **THEN** it SHALL log `log.info('checking domain whitelist', { domain })` before the check
- **THEN** if the domain is not whitelisted, it SHALL log `log.info('domain not whitelisted, skipping', { domain })` before returning

#### Scenario: Domain mute check logged
- **WHEN** `bootstrapContentScript()` checks whether the domain is muted
- **THEN** if the domain is muted, it SHALL log `log.info('domain muted, skipping', { domain })` before returning

#### Scenario: Feature activation logged
- **WHEN** `bootstrapContentScript()` activates features via `registry.activateAll()`
- **THEN** it SHALL log `log.info('activating features', { domain, toggleCount })` before activation
- **THEN** after activation, it SHALL log `log.info('bootstrap complete', { domain, activeFeatures })` where `activeFeatures` is the list returned by `registry.getActive()`

#### Scenario: Subscription status fetch logged
- **WHEN** `bootstrapContentScript()` fetches the subscription status
- **THEN** it SHALL log `log.debug('fetching subscription status')` before the fetch
- **THEN** it SHALL log `log.debug('subscription status received', { tier })` after receiving it

### Requirement: Feature registry logs per-feature activation decisions
The `FeatureRegistry.activateAll()` method SHALL log the activation decision for each registered feature, using the `content:registry` component tag.

#### Scenario: Feature skipped by toggle
- **WHEN** `activateAll()` processes a feature whose toggle is `false`
- **THEN** it SHALL log `log.debug('feature skipped (toggle off)', { featureId })`

#### Scenario: Feature skipped by shouldActivate
- **WHEN** `activateAll()` processes a feature whose `shouldActivate()` returns `false`
- **THEN** it SHALL log `log.debug('feature skipped (shouldActivate false)', { featureId })`

#### Scenario: Feature mounted
- **WHEN** `activateAll()` successfully calls `feature.mount(container)`
- **THEN** it SHALL log `log.debug('feature mounted', { featureId })`

#### Scenario: Feature unmount logged
- **WHEN** `deactivateAll()` unmounts a feature
- **THEN** it SHALL log `log.debug('feature unmounted', { featureId })`

### Requirement: Background service worker logs lifecycle events
The background service worker SHALL log key lifecycle events using the `bg:alarms` and `bg:handlers` component tags.

#### Scenario: Side panel behavior configured logged
- **WHEN** `defineBackground()` sets side panel behavior
- **THEN** it SHALL log `log.info('side panel behavior configured')`

#### Scenario: Alarm trigger logged
- **WHEN** an alarm fires (e.g., `license-refresh`)
- **THEN** it SHALL log `log.info('alarm fired', { name: alarm.name })`

#### Scenario: Startup license check logged
- **WHEN** `runtime.onStartup` triggers a license refresh check
- **THEN** it SHALL log `log.info('startup: checking license refresh')`

#### Scenario: Checkout URL detection logged
- **WHEN** `tabs.onUpdated` detects a success URL
- **THEN** it SHALL log `log.info('checkout success URL detected, refreshing license')`

### Requirement: Background service worker silent catch blocks replaced with error logging
All `catch {}` blocks in the background service worker entry (`src/entrypoints/background/index.ts`) SHALL capture the error parameter and log it.

#### Scenario: applyBreathingLightToTabs catch logged
- **WHEN** `applyBreathingLightToTabs` catches an error
- **THEN** it SHALL log `log.error('failed to apply breathing light', error)`

#### Scenario: Alarm handler catch logged
- **WHEN** the alarm handler catches an error during license refresh
- **THEN** it SHALL log `log.error('alarm handler failed', error)`

#### Scenario: Startup handler catch logged
- **WHEN** the startup handler catches an error
- **THEN** it SHALL log `log.error('startup license check failed', error)`

#### Scenario: Tab updated handler catch logged
- **WHEN** the tab update handler catches an error during checkout detection
- **THEN** it SHALL log `log.error('checkout detection failed', error)`

### Requirement: Background message handlers log dispatch and errors
The message handlers in `src/entrypoints/background/handlers.ts` SHALL log errors from catch blocks using the `bg:handlers` component tag.

#### Scenario: Subscription status handler catch logged
- **WHEN** the `getSubscriptionStatus` handler catches an error
- **THEN** it SHALL log `log.error('getSubscriptionStatus failed', error)`

#### Scenario: Trial activation handler catch logged
- **WHEN** the `activateTrial` handler catches an error
- **THEN** it SHALL log `log.error('activateTrial failed', error)`

#### Scenario: License refresh handler catch logged
- **WHEN** the `refreshLicense` handler catches an error
- **THEN** it SHALL log `log.error('refreshLicense failed', error)`

#### Scenario: Backend license refresh catch logged
- **WHEN** `refreshLicenseFromBackend` catches a fetch error
- **THEN** it SHALL log `log.error('backend license refresh failed', error)`

#### Scenario: Checkout URL handler catch logged
- **WHEN** the `getCheckoutUrl` handler catches an error
- **THEN** it SHALL log `log.error('getCheckoutUrl failed', error)`

#### Scenario: Billing portal handler catch logged
- **WHEN** the `getBillingPortalUrl` handler catches an error
- **THEN** it SHALL log `log.error('getBillingPortalUrl failed', error)`

#### Scenario: LLM score catch logged
- **WHEN** `scoreCandidatesWithLlm` catches an error during candidate scoring
- **THEN** it SHALL log `log.error('LLM scoring failed for candidate', error)`

#### Scenario: Page content fetch catch logged
- **WHEN** `fetchPageContent` catches an error
- **THEN** it SHALL log `log.error('failed to fetch page content', error)`
