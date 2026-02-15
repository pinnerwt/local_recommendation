## Context

The extension gates all feature activation through a single decision point: `isDomainWhitelisted(domain)` in `state-store.ts`. This function checks whether a domain exists in a `string[]` stored at `local:domainWhitelist`. Every consumer — content script bootstrap, icon toggle, side panel domain state — calls this function and treats `true` as "extension active on this domain."

Currently this is whitelist-only: empty list = nothing active. Users who want the extension everywhere must manually add every site. The proposal calls for a blacklist mode where all sites are active by default except those explicitly excluded.

The key architectural insight is that the `isDomainWhitelisted` function is the **only** decision point. Content script, icon toggle, side panel, and all features consume its boolean result without knowing the underlying mode. This means mode-awareness can be contained almost entirely within the storage/state layer.

## Goals / Non-Goals

**Goals:**
- User can choose between whitelist mode (opt-in, current) and blacklist mode (opt-out, new)
- Switching modes preserves both domain lists — no data loss
- Default to whitelist mode for backward compatibility with existing users
- Minimal API surface change — reuse existing `isDomainWhitelisted`/`toggleDomain` signatures where possible
- Settings UI adapts labels and domain list based on active mode

**Non-Goals:**
- Per-feature mode (e.g., whitelist for preload, blacklist for summaries) — single global mode only
- Migrating the recommendation filter's independent `'-domain'` prefix convention — that system is separate
- Renaming `isDomainWhitelisted` throughout the codebase — the function semantically becomes "is domain active" but renaming is a cosmetic refactor, not a behavioral change
- Domain pattern matching (e.g., `*.example.com`) — plain domain strings only, matching current whitelist behavior

## Decisions

### 1. Single function, mode-aware internals

**Decision**: Keep `isDomainWhitelisted(domain)` as the public API. Internally, it reads `domainFilterMode` and checks the appropriate list.

**Why**: Every consumer already calls this function. Changing the signature or adding a parallel `isDomainBlacklisted` would require updating content script, icon toggle, side panel, chat controller, and all tests. Keeping the same function means zero changes to consumers.

**Alternative considered**: New `isDomainActive(domain)` function that replaces `isDomainWhitelisted` everywhere. Rejected — same behavioral outcome with unnecessary churn across 10+ files and their tests.

### 2. Two separate stored lists

**Decision**: Store `domainBlacklist: string[]` at `local:domainBlacklist` independently from existing `local:domainWhitelist`. Add `domainFilterMode: 'whitelist' | 'blacklist'` at `local:domainFilterMode` defaulting to `'whitelist'`.

**Why**: Users may build a carefully curated whitelist over weeks/months. If they try blacklist mode and switch back, their whitelist must still be intact. Two independent lists prevent data loss on mode switch.

**Alternative considered**: Single list with mode toggle that reinterprets the list semantics. Rejected — switching modes would make existing domains mean the opposite, which is confusing and destructive.

### 3. Reuse `toggleDomain` with mode-awareness

**Decision**: `toggleDomain(domain)` operates on whichever list is active based on current mode. In whitelist mode, it toggles in `domainWhitelist`. In blacklist mode, it toggles in `domainBlacklist`.

**Why**: The side panel Enable/Disable button and options page add/remove both call `toggleDomain`. Making it mode-aware means these UI touchpoints work without changes to their calling code.

**Implication**: `getWhitelistedDomains()` also becomes mode-aware, returning the active list. This keeps the extraction plans section working (it iterates `getWhitelistedDomains()` to show per-domain plans).

### 4. New messaging contract additions

**Decision**: Add three new messages to `ProtocolMap`:
- `getFilterMode(): 'whitelist' | 'blacklist'`
- `setFilterMode(data: { mode: 'whitelist' | 'blacklist' }): void`
- `getDomainList(): string[]` (alias for the active list — optional, since `getWhitelistedDomains` already returns it)

**Why**: The settings page needs to read/write the mode. Minimal additions — no need for separate `getBlacklistedDomains`/`toggleBlacklistDomain` since `toggleDomain` and `getWhitelistedDomains` are already mode-aware.

### 5. Settings UI: mode toggle above domain list

**Decision**: Replace the "Domain Whitelist" section with a "Domain Filter" section containing:
1. A segmented control / radio toggle: `Whitelist` | `Blacklist`
2. Contextual label: "Enabled Sites" (whitelist mode) or "Disabled Sites" (blacklist mode)
3. Same add/remove/search UI — the `DomainWhitelistSection` controller logic is reusable

**Why**: The domain management operations (add, remove, search, validate) are identical regardless of mode. Only the labels and which underlying list is being modified differ. Reuse the existing controller by parameterizing the deps based on active mode.

### 6. Section config: single `'domain-filter'` section replaces `'domain-whitelist'`

**Decision**: Rename the `SectionId` from `'domain-whitelist'` to `'domain-filter'`. The `SECTION_DEFINITIONS` entry title becomes `'Domain Filter'`. The `SectionDepsMap` entry adds `getMode`/`setMode` alongside existing `loadDomains`/`addDomain`/`removeDomain`.

**Why**: Avoids having two separate sections for whitelist and blacklist management. One section handles both modes with a toggle at the top.

## Risks / Trade-offs

**[Risk] Extraction plans depend on `getWhitelistedDomains()`** → In blacklist mode, `getWhitelistedDomains()` returns the blacklist (disabled sites). Extraction plans iterate this list to show per-domain plans, which would then show plans for disabled sites instead of enabled ones.
→ **Mitigation**: For blacklist mode, extraction plans should show plans for ALL domains that have cached plans (since almost all domains are active). This requires a minor adjustment in the extraction plans section deps to not filter by domain list when in blacklist mode.

**[Risk] Content script runs on `<all_urls>` already** → The content script manifest match pattern is `<all_urls>`, so the script loads everywhere and checks `isDomainWhitelisted()` to decide whether to activate. In blacklist mode with a short blacklist, this means features activate on nearly every page, which increases resource usage.
→ **Mitigation**: Acceptable trade-off — the user explicitly chose blacklist mode. The mute feature already exists as a per-session override. No architectural change needed.

**[Risk] `SectionId` rename from `'domain-whitelist'` to `'domain-filter'`** → This is a breaking change if anything persists the section ID.
→ **Mitigation**: Section IDs are only used in-memory for component rendering. Nothing is persisted. Safe to rename.

**[Risk] Side panel label confusion** → The Enable/Disable button currently means "add to / remove from whitelist." In blacklist mode, Enable means "remove from blacklist" and Disable means "add to blacklist." The button labels should still say Enable/Disable since they describe the *effect* on the domain, not the list operation.
→ **Mitigation**: No label change needed — "Enable" = make extension active here, "Disable" = make extension inactive here. The underlying list operation is abstracted by `toggleDomain`.
