## Why

The extension currently only supports whitelist mode — all features are disabled by default and users must manually enable each site. This works for privacy-conscious users who want tight control, but creates friction for users who want the extension active everywhere except a few distracting sites. Adding a blacklist mode (enable all, disable on certain sites) gives users a choice that matches their workflow.

## What Changes

- Add a **domain filter mode** setting: `whitelist` (current behavior) or `blacklist` (new)
- In blacklist mode, the extension activates on **all** domains except those in a user-managed blacklist
- The `isDomainWhitelisted` decision point (used by content script gate, icon toggle, side panel) becomes mode-aware: whitelist mode checks inclusion in whitelist; blacklist mode checks exclusion from blacklist
- A new storage item `domainBlacklist: string[]` stores blacklisted domains independently from the existing whitelist, so users can switch modes without losing data
- The settings page "Domain Whitelist" section becomes mode-aware: shows the relevant domain list and a mode toggle
- The side panel Enable/Disable button semantics adapt to the active mode

## Capabilities

### New Capabilities
- `domain-filter-mode`: Mode toggle (whitelist vs blacklist) that controls how domain activation is evaluated, including storage for blacklisted domains and a unified `isDomainActive` decision function

### Modified Capabilities
- `extension-core`: The domain activation check (`isDomainWhitelisted`) becomes mode-aware — in blacklist mode, domains NOT in the blacklist are treated as active. Icon toggle and domain state reflect the active mode.
- `settings-page`: The "Domain Whitelist" section becomes a mode-aware "Domain Filter" section with a whitelist/blacklist mode selector and contextual domain list management.

## Impact

- **Storage**: New `local:domainBlacklist` (string array) and `local:domainFilterMode` ('whitelist' | 'blacklist') items in `settings.ts`
- **State management**: `isDomainWhitelisted` in `state-store.ts` gains mode-aware logic; new `getFilterMode`/`setFilterMode` exports
- **Messaging**: New RPC messages `getFilterMode`, `setFilterMode`, `getBlacklistedDomains`, `toggleBlacklistDomain` in `contracts.ts` and `handlers.ts`
- **Content script**: No change — already abstracts through `isDomainWhitelisted()` in `BootstrapDeps`
- **Icon toggle**: No change — already abstracts through `isDomainWhitelisted()`
- **Side panel**: No change — `DomainState.whitelisted` field semantics hold (means "active on this domain")
- **Options UI**: `DomainWhitelistSection` component and `section-config.ts` updated to render mode toggle and contextual domain list
- **Recommendation filter**: No change — its own whitelist/blacklist (`-` prefix) convention in `filter.ts` is independent of the domain filter mode
- **Feature specs** (content-filter, predictive-preload, etc.): No requirement changes — they activate via the content script gate which already calls `isDomainWhitelisted()`
- **Backward compatibility**: Default mode is `whitelist`, preserving existing behavior for all current users
