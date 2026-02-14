## 1. Extend DomainState type and loadDomainState logic

- [x] 1.1 Write tests for `reason` field in `loadDomainState()`: unsupported protocol returns `reason: 'unsupported-page'`, empty tab array returns `reason: 'no-tab'`, missing URL returns `reason: 'no-tab'`, messaging error (isDomainWhitelisted rejects) returns `reason: 'error'`, successful resolution returns `reason: null` (`sidepanel.test.ts`)
- [x] 1.2 Add `reason: 'unsupported-page' | 'no-tab' | 'error' | null` to `DomainState` interface in `chat-controller.ts`
- [x] 1.3 Update `INITIAL_DOMAIN_STATE` to include `reason: null`
- [x] 1.4 Update `loadDomainState()` — no-tab/missing-URL path returns `reason: 'no-tab'`, non-http/https protocol returns `reason: 'unsupported-page'`, URL parse catch returns `reason: 'unsupported-page'`, outer catch returns `reason: 'error'`, success returns `reason: null`
- [x] 1.5 Update existing `loadDomainState` tests to assert `reason` field on all return paths
- [x] 1.6 Run `bun test sidepanel.test.ts` — all tests pass

## 2. Always-render domain strip with state branching

- [x] 2.1 Write tests for domain strip rendering: loading state shows loading indicator, resolved domain shows hostname + Enable/Disable button, `reason: 'unsupported-page'` shows "Not available on this page", `reason: 'error'` shows error notice + Retry button, `reason: 'no-tab'` shows "No active tab detected", Retry button calls `refreshDomainState()` (`sidepanel.test.ts`)
- [x] 2.2 Replace the conditional render `{domainState.domain && !domainState.loading && (...)}` in `App.tsx` with an always-rendered `<div style={panelStyles.domainStrip}>` containing state-branched inner content: loading → pulse dot + "Detecting page...", domain resolved → existing hostname + buttons (unchanged), `reason: 'unsupported-page'` → muted text notice, `reason: 'no-tab'` → muted text notice, `reason: 'error'` → error text + Retry button wired to `refreshDomainState()`
- [x] 2.3 Update `handleToggleDomain` and `handleMuteDomain` to include `reason` field in the `setDomainState` calls
- [x] 2.4 Run `bun test sidepanel.test.ts` — all tests pass

## 3. Tab switch and navigation listeners

- [x] 3.1 Write tests for tab event listeners: `chrome.tabs.onActivated` triggers `refreshDomainState()`, `chrome.tabs.onUpdated` with `changeInfo.url` triggers `refreshDomainState()`, listeners are removed on component unmount (`sidepanel.test.ts`)
- [x] 3.2 Add a new `useEffect` in `App.tsx` that registers `chrome.tabs.onActivated.addListener` (calls `refreshDomainState()`) and `chrome.tabs.onUpdated.addListener` (calls `refreshDomainState()` when `changeInfo.url` is present), with cleanup returning `.removeListener()` for both
- [x] 3.3 Run `bun test sidepanel.test.ts` — all tests pass

## 4. Final verification

- [x] 4.1 Run full test suite `bun test` — no regressions
- [x] 4.2 Run `lsp_diagnostics` on `chat-controller.ts` and `App.tsx` — no type errors
