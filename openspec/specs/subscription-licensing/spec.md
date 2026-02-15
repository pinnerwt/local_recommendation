## ADDED Requirements

### Requirement: Subscription tier constants
The subscription module SHALL define the feature tier mapping as constants.

#### Scenario: Free features are defined
- **WHEN** the `FREE_FEATURES` constant is referenced
- **THEN** it SHALL contain exactly `['predictive-preload', 'intent-labeling', 'content-filter', 'auto-interactions']`

#### Scenario: Premium features are defined
- **WHEN** the `PREMIUM_FEATURES` constant is referenced
- **THEN** it SHALL contain exactly `['discovery-feed', 'web-summaries', 'browser-agent', 'temporal-routines']`

#### Scenario: Cache TTL is defined
- **WHEN** the `LICENSE_CACHE_TTL` constant is referenced
- **THEN** it SHALL equal 72 hours in milliseconds (259200000)

### Requirement: Subscription types
The subscription module SHALL export TypeScript types for subscription state.

#### Scenario: SubscriptionTier type defined
- **WHEN** the `SubscriptionTier` type is used
- **THEN** it SHALL be a union of `'free' | 'trial' | 'premium'`

#### Scenario: SubscriptionStatus type defined
- **WHEN** the `SubscriptionStatus` type is used
- **THEN** it SHALL contain `tier` (SubscriptionTier), `trial` (boolean), `expiresAt` (string, ISO 8601), `featuresEnabled` (string array of feature IDs), `lastValidated` (number, timestamp), and `cachedAt` (number, timestamp)

### Requirement: Subscription storage items
The subscription module SHALL define WXT storage items following the existing `storage.defineItem()` pattern.

#### Scenario: License token stored
- **WHEN** a license token is received from the backend
- **THEN** it SHALL be stored via `storage.defineItem<string>('local:licenseToken', { fallback: '' })`

#### Scenario: Subscription status stored
- **WHEN** subscription status is received or computed
- **THEN** it SHALL be stored via `storage.defineItem<SubscriptionStatus>('local:subscriptionStatus', { fallback: <default free status> })`

#### Scenario: Trial activation timestamp stored
- **WHEN** a trial is activated
- **THEN** the activation timestamp SHALL be stored via `storage.defineItem<number | null>('local:trialActivatedAt', { fallback: null })`

### Requirement: Feature unlock check
The subscription module SHALL export an `isFeatureUnlocked(featureId, status)` function.

#### Scenario: Free feature unlocked on free tier
- **WHEN** `isFeatureUnlocked('predictive-preload', freeStatus)` is called where `freeStatus.tier` is `'free'`
- **THEN** the result SHALL be `true`

#### Scenario: Premium feature locked on free tier
- **WHEN** `isFeatureUnlocked('discovery-feed', freeStatus)` is called where `freeStatus.tier` is `'free'`
- **THEN** the result SHALL be `false`

#### Scenario: All features unlocked on premium tier
- **WHEN** `isFeatureUnlocked(anyFeatureId, premiumStatus)` is called where `premiumStatus.tier` is `'premium'`
- **THEN** the result SHALL be `true` for all 8 feature IDs

#### Scenario: All features unlocked on trial tier
- **WHEN** `isFeatureUnlocked(anyFeatureId, trialStatus)` is called where `trialStatus.tier` is `'trial'`
- **THEN** the result SHALL be `true` for all 8 feature IDs

### Requirement: License cache validity check
The subscription module SHALL export `isLicenseCacheValid(status)` and `shouldRefreshLicense(status)` functions.

#### Scenario: Cache valid within 72 hours
- **WHEN** `isLicenseCacheValid(status)` is called and `Date.now() - status.cachedAt` is less than 72 hours
- **THEN** the result SHALL be `true`

#### Scenario: Cache invalid after 72 hours
- **WHEN** `isLicenseCacheValid(status)` is called and `Date.now() - status.cachedAt` is 72 hours or more
- **THEN** the result SHALL be `false`

#### Scenario: Refresh needed after 12 hours
- **WHEN** `shouldRefreshLicense(status)` is called and `Date.now() - status.lastValidated` exceeds 12 hours
- **THEN** the result SHALL be `true`

### Requirement: Toggle-entitlement merge function
The subscription module SHALL export a `mergeTogglesWithEntitlements(userToggles, status)` function that produces the final toggle map.

#### Scenario: Premium tier respects user-disabled free feature
- **WHEN** `mergeTogglesWithEntitlements` is called with `userToggles['predictive-preload'] = false` and a premium-tier status
- **THEN** the result SHALL have `predictive-preload` equal to `false` (user preference preserved)

#### Scenario: Premium tier enables all premium features
- **WHEN** `mergeTogglesWithEntitlements` is called with default user toggles and a premium-tier status
- **THEN** the result SHALL have all 8 features set to `true`

#### Scenario: Free tier forces premium features off
- **WHEN** `mergeTogglesWithEntitlements` is called with any user toggles and a free-tier status
- **THEN** the result SHALL have `discovery-feed`, `web-summaries`, `browser-agent`, and `temporal-routines` set to `false` regardless of user toggle values

#### Scenario: Free tier preserves free feature user preferences
- **WHEN** `mergeTogglesWithEntitlements` is called with `userToggles['content-filter'] = false` and a free-tier status
- **THEN** the result SHALL have `content-filter` equal to `false`

### Requirement: Subscription messaging protocol
The extension messaging protocol SHALL include 5 new messages for subscription operations.

#### Scenario: getSubscriptionStatus message defined
- **WHEN** `sendMessage('getSubscriptionStatus')` is called
- **THEN** it SHALL return a `SubscriptionStatus` object from cached storage

#### Scenario: activateTrial message defined
- **WHEN** `sendMessage('activateTrial', { fingerprint })` is called
- **THEN** it SHALL call the backend `/api/v1/trial/activate`, store the returned token and status, and return `{ licenseToken, status }`

#### Scenario: refreshLicense message defined
- **WHEN** `sendMessage('refreshLicense')` is called
- **THEN** it SHALL call the backend `/api/v1/license/validate`, update the cached status, and return the updated `SubscriptionStatus`

#### Scenario: getCheckoutUrl message defined
- **WHEN** `sendMessage('getCheckoutUrl', { plan, email })` is called
- **THEN** it SHALL call the backend `/api/v1/checkout/create` and return `{ checkoutUrl }`

#### Scenario: getBillingPortalUrl message defined
- **WHEN** `sendMessage('getBillingPortalUrl')` is called
- **THEN** it SHALL call the backend `/api/v1/billing-portal` and return `{ portalUrl }`
