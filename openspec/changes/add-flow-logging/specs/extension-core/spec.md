## ADDED Requirements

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
