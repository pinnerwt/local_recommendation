## 1. Storage Layer

- [x] 1.1 Add `domainBlacklist` storage item to `src/infra/storage/settings.ts` — `storage.defineItem<string[]>('local:domainBlacklist', { fallback: [] })`
- [x] 1.2 Add `domainFilterMode` storage item to `src/infra/storage/settings.ts` — `storage.defineItem<'whitelist' | 'blacklist'>('local:domainFilterMode', { fallback: 'whitelist' })`

## 2. State Management

- [x] 2.1 Write tests for mode-aware `isDomainWhitelisted` in `src/infra/storage/storage.test.ts` — whitelist mode returns true for listed domains, blacklist mode returns true for unlisted domains
- [x] 2.2 Write tests for mode-aware `toggleDomain` in `src/infra/storage/storage.test.ts` — whitelist mode toggles whitelist, blacklist mode toggles blacklist, opposite list unchanged
- [x] 2.3 Write tests for mode-aware `getWhitelistedDomains` in `src/infra/storage/storage.test.ts` — returns whitelist in whitelist mode, returns blacklist in blacklist mode
- [x] 2.4 Write tests for `getFilterMode` / `setFilterMode` in `src/infra/storage/storage.test.ts`
- [x] 2.5 Update `isDomainWhitelisted` in `src/infra/storage/state-store.ts` to read `domainFilterMode` and check appropriate list
- [x] 2.6 Update `toggleDomain` in `src/infra/storage/state-store.ts` to operate on active list based on mode
- [x] 2.7 Update `getWhitelistedDomains` in `src/infra/storage/state-store.ts` to return active list based on mode
- [x] 2.8 Add `getFilterMode` and `setFilterMode` exports to `src/infra/storage/state-store.ts`

## 3. Messaging Protocol

- [x] 3.1 Add `getFilterMode` and `setFilterMode` to `ProtocolMap` in `src/infra/messaging/contracts.ts`
- [x] 3.2 Register `getFilterMode` and `setFilterMode` handlers in `src/entrypoints/background/handlers.ts`
- [x] 3.3 Write tests for the new message handlers in `src/entrypoints/background/background.test.ts`

## 4. Settings Page — Section Config

- [x] 4.1 Rename `SectionId` entry from `'domain-whitelist'` to `'domain-filter'` in `src/entrypoints/options/section-config.ts`
- [x] 4.2 Update `SECTION_DEFINITIONS` title from `'Domain Whitelist'` to `'Domain Filter'`
- [x] 4.3 Add `DomainFilterDeps` interface with `getMode`, `setMode`, `loadDomains`, `addDomain`, `removeDomain` to `SectionDepsMap`
- [x] 4.4 Update `createSectionDeps` case for `'domain-filter'` to include `getMode`/`setMode` calls via `send('getFilterMode')` and `send('setFilterMode', { mode })`
- [x] 4.5 Update tests in `src/entrypoints/options/options-page.test.ts` for the renamed section and new deps

## 5. Settings Page — UI Component

- [x] 5.1 Rename `DomainWhitelistSection.ts` to `DomainFilterSection.ts` and update `WhitelistDeps` to `DomainFilterDeps` (add `getMode`/`setMode`)
- [x] 5.2 Update `DomainWhitelistUI` component in `src/entrypoints/options/App.tsx` to `DomainFilterUI` — add mode selector (segmented control), contextual labels ("Enabled Sites" / "Disabled Sites"), and reload domain list on mode switch
- [x] 5.3 Update `SECTION_COMPONENTS` map in `App.tsx` from `'domain-whitelist': DomainWhitelistUI` to `'domain-filter': DomainFilterUI`
- [x] 5.4 Update import references from `DomainWhitelistSection` to `DomainFilterSection` across options files

## 6. Existing Tests Update

- [x] 6.1 Update `src/entrypoints/background/background.test.ts` — existing whitelist CRUD tests should still pass (whitelist mode is default)
- [x] 6.2 Update `src/entrypoints/content/content.test.ts` — verify existing "non-whitelisted domain" tests still pass under default whitelist mode
- [x] 6.3 Update `src/test-integration/integration.test.ts` — add blacklist mode integration test covering toggle → activation → icon flow

## 7. Verification

- [x] 7.1 Run full test suite (`bun test`) — all existing tests pass with no regressions
- [x] 7.2 Run LSP diagnostics on all changed files — no type errors
