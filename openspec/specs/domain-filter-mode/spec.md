## ADDED Requirements

### Requirement: Domain filter mode storage
The system SHALL store a domain filter mode setting at `local:domainFilterMode` with type `'whitelist' | 'blacklist'`, defaulting to `'whitelist'`.

#### Scenario: Default mode is whitelist
- **WHEN** the extension is installed fresh with no prior data
- **THEN** `domainFilterMode` SHALL resolve to `'whitelist'`

#### Scenario: Mode persists across browser restarts
- **WHEN** the user sets the filter mode to `'blacklist'`
- **THEN** the mode SHALL be stored in `chrome.storage.local`
- **THEN** on next browser session start, `domainFilterMode` SHALL resolve to `'blacklist'`

### Requirement: Domain blacklist storage
The system SHALL store a blacklisted domains list at `local:domainBlacklist` as a `string[]`, defaulting to an empty array. This list is independent from the existing `local:domainWhitelist`.

#### Scenario: Default blacklist is empty
- **WHEN** the extension is installed fresh
- **THEN** `domainBlacklist` SHALL resolve to `[]`

#### Scenario: Blacklist persists independently from whitelist
- **WHEN** the user adds `example.com` to the blacklist in blacklist mode
- **THEN** the `domainBlacklist` array SHALL contain `'example.com'`
- **THEN** the `domainWhitelist` array SHALL be unchanged

### Requirement: isDomainWhitelisted is mode-aware
The `isDomainWhitelisted(domain)` function SHALL evaluate domain activation based on the current filter mode. In whitelist mode, it SHALL return `true` if the domain is in `domainWhitelist`. In blacklist mode, it SHALL return `true` if the domain is NOT in `domainBlacklist`.

#### Scenario: Whitelist mode — domain in list returns true
- **WHEN** `domainFilterMode` is `'whitelist'`
- **WHEN** `domainWhitelist` contains `'example.com'`
- **THEN** `isDomainWhitelisted('example.com')` SHALL return `true`

#### Scenario: Whitelist mode — domain not in list returns false
- **WHEN** `domainFilterMode` is `'whitelist'`
- **WHEN** `domainWhitelist` does not contain `'unknown.org'`
- **THEN** `isDomainWhitelisted('unknown.org')` SHALL return `false`

#### Scenario: Blacklist mode — domain in blacklist returns false
- **WHEN** `domainFilterMode` is `'blacklist'`
- **WHEN** `domainBlacklist` contains `'distraction.com'`
- **THEN** `isDomainWhitelisted('distraction.com')` SHALL return `false`

#### Scenario: Blacklist mode — domain not in blacklist returns true
- **WHEN** `domainFilterMode` is `'blacklist'`
- **WHEN** `domainBlacklist` does not contain `'productive.dev'`
- **THEN** `isDomainWhitelisted('productive.dev')` SHALL return `true`

### Requirement: toggleDomain is mode-aware
The `toggleDomain(domain)` function SHALL add or remove the domain from the active list based on the current filter mode. In whitelist mode, it SHALL operate on `domainWhitelist`. In blacklist mode, it SHALL operate on `domainBlacklist`.

#### Scenario: Whitelist mode — toggle adds to whitelist
- **WHEN** `domainFilterMode` is `'whitelist'`
- **WHEN** `domainWhitelist` does not contain `'new.dev'`
- **THEN** `toggleDomain('new.dev')` SHALL add `'new.dev'` to `domainWhitelist` and return `true`
- **THEN** `domainBlacklist` SHALL be unchanged

#### Scenario: Whitelist mode — toggle removes from whitelist
- **WHEN** `domainFilterMode` is `'whitelist'`
- **WHEN** `domainWhitelist` contains `'old.dev'`
- **THEN** `toggleDomain('old.dev')` SHALL remove `'old.dev'` from `domainWhitelist` and return `false`

#### Scenario: Blacklist mode — toggle adds to blacklist
- **WHEN** `domainFilterMode` is `'blacklist'`
- **WHEN** `domainBlacklist` does not contain `'block.me'`
- **THEN** `toggleDomain('block.me')` SHALL add `'block.me'` to `domainBlacklist` and return `true`
- **THEN** `domainWhitelist` SHALL be unchanged

#### Scenario: Blacklist mode — toggle removes from blacklist
- **WHEN** `domainFilterMode` is `'blacklist'`
- **WHEN** `domainBlacklist` contains `'unblock.me'`
- **THEN** `toggleDomain('unblock.me')` SHALL remove `'unblock.me'` from `domainBlacklist` and return `false`

### Requirement: getWhitelistedDomains returns active list
The `getWhitelistedDomains()` function SHALL return the domain list for the currently active filter mode. In whitelist mode, it SHALL return `domainWhitelist`. In blacklist mode, it SHALL return `domainBlacklist`.

#### Scenario: Whitelist mode returns whitelist
- **WHEN** `domainFilterMode` is `'whitelist'`
- **THEN** `getWhitelistedDomains()` SHALL return the contents of `domainWhitelist`

#### Scenario: Blacklist mode returns blacklist
- **WHEN** `domainFilterMode` is `'blacklist'`
- **THEN** `getWhitelistedDomains()` SHALL return the contents of `domainBlacklist`

### Requirement: Filter mode getter and setter
The system SHALL expose `getFilterMode()` and `setFilterMode(mode)` functions to read and write the current domain filter mode.

#### Scenario: getFilterMode returns current mode
- **WHEN** `domainFilterMode` is `'blacklist'`
- **THEN** `getFilterMode()` SHALL return `'blacklist'`

#### Scenario: setFilterMode updates mode
- **WHEN** `setFilterMode('blacklist')` is called
- **THEN** `domainFilterMode` SHALL be `'blacklist'`
- **THEN** subsequent calls to `isDomainWhitelisted`, `toggleDomain`, and `getWhitelistedDomains` SHALL use blacklist logic

### Requirement: Filter mode messaging protocol
The `ProtocolMap` SHALL include `getFilterMode` and `setFilterMode` messages, and the background service worker SHALL register handlers for them.

#### Scenario: getFilterMode message handler registered
- **WHEN** `registerMessageHandlers()` is called
- **THEN** a handler for `getFilterMode` SHALL be registered that returns the current mode

#### Scenario: setFilterMode message handler registered
- **WHEN** `registerMessageHandlers()` is called
- **THEN** a handler for `setFilterMode` SHALL be registered that accepts `{ mode: 'whitelist' | 'blacklist' }` and updates the stored mode

#### Scenario: ProtocolMap type includes filter mode messages
- **WHEN** the `ProtocolMap` interface is defined
- **THEN** it SHALL include `getFilterMode(): 'whitelist' | 'blacklist'`
- **THEN** it SHALL include `setFilterMode(data: { mode: 'whitelist' | 'blacklist' }): void`
