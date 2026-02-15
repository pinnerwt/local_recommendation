## ADDED Requirements

### Requirement: Subscription-aware feature activation
The content script bootstrap SHALL fetch subscription status and merge it with user toggles before calling `activateAll()`.

#### Scenario: Free tier activates only free features
- **WHEN** the content script bootstraps on a whitelisted domain with a free-tier subscription
- **THEN** `activateAll()` SHALL be called with merged toggles where premium features are `false`
- **THEN** only predictive-preload, intent-labeling, content-filter, and auto-interactions SHALL mount

#### Scenario: Premium tier activates all features
- **WHEN** the content script bootstraps with a premium-tier subscription
- **THEN** `activateAll()` SHALL be called with merged toggles where all user-enabled features are `true`
- **THEN** all 8 features SHALL mount (assuming the user has not toggled any off)

#### Scenario: Trial tier activates all features
- **WHEN** the content script bootstraps with an active trial subscription
- **THEN** `activateAll()` SHALL be called with all features enabled (same as premium)

#### Scenario: User toggle preferences preserved on premium
- **WHEN** a premium user has toggled off `predictive-preload` in settings
- **THEN** `activateAll()` SHALL receive `predictive-preload: false`
- **THEN** the predictive-preload feature SHALL NOT mount

#### Scenario: Expired trial with no subscription degrades to free
- **WHEN** the content script bootstraps with an expired trial and no active subscription
- **THEN** `activateAll()` SHALL be called with premium features set to `false`

### Requirement: License refresh on extension startup
The background service worker SHALL refresh the license on startup if the cache is stale.

#### Scenario: Stale cache triggers refresh on startup
- **WHEN** `runtime.onStartup` fires and `shouldRefreshLicense(cachedStatus)` returns `true`
- **THEN** the background worker SHALL call the backend `/api/v1/license/validate` and update the cached status

#### Scenario: Fresh cache skips refresh on startup
- **WHEN** `runtime.onStartup` fires and `shouldRefreshLicense(cachedStatus)` returns `false`
- **THEN** the background worker SHALL NOT make a network call

### Requirement: Periodic license refresh via alarm
The background service worker SHALL create a `chrome.alarms` alarm for periodic license validation.

#### Scenario: Alarm registered on install
- **WHEN** `runtime.onInstalled` fires
- **THEN** `chrome.alarms.create('license-refresh', { periodInMinutes: 720 })` SHALL be called (12-hour interval)

#### Scenario: Alarm triggers license refresh
- **WHEN** the `license-refresh` alarm fires
- **THEN** the background worker SHALL call the backend `/api/v1/license/validate`
- **THEN** the cached subscription status SHALL be updated with the response

#### Scenario: Backend unreachable during alarm refresh
- **WHEN** the alarm fires and the backend is unreachable
- **THEN** the cached subscription status SHALL be retained unchanged
- **THEN** the extension SHALL continue operating on the cached status

### Requirement: Checkout completion detection
The background service worker SHALL detect when a Stripe Checkout session completes and trigger an immediate license refresh.

#### Scenario: Success URL detected triggers refresh
- **WHEN** a tab navigates to a URL matching the Stripe Checkout success pattern
- **THEN** the background worker SHALL immediately call `refreshLicense`
- **THEN** the cached subscription status SHALL update to reflect the new subscription

### Requirement: Offline grace period
The extension SHALL continue operating on cached subscription state when the backend is unreachable, degrading to free tier after 72 hours.

#### Scenario: Cached premium license used within 72h
- **WHEN** the backend is unreachable and the cached status has `tier: "premium"` with `cachedAt` less than 72 hours ago
- **THEN** the extension SHALL activate all premium features as if the user were online

#### Scenario: Cache expired after 72h degrades to free
- **WHEN** the backend is unreachable and `cachedAt` is 72 hours or more in the past
- **THEN** the extension SHALL treat the subscription as `tier: "free"`
- **THEN** only free features SHALL activate
