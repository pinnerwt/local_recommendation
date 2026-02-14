## 1. Rename entrypoint

- [x] 1.1 Rename `src/entrypoints/options/` directory to `src/entrypoints/settings/`
- [x] 1.2 Verify WXT builds `settings.html` as an unlisted page (no `options_ui` in manifest output)

## 2. Add `openSettings` RPC contract and handler

- [x] 2.1 Add `openSettings(): void` to `ProtocolMap` in `src/infra/messaging/contracts.ts`
- [x] 2.2 Write tests for the `openSettings` handler: creates tab with `active: false` using `chrome.runtime.getURL('/settings.html')`, reuses existing tab if already open
- [x] 2.3 Implement `openSettings` handler in `src/entrypoints/background/handlers.ts` with tab dedup logic (`chrome.tabs.query` + `chrome.tabs.update` or `chrome.tabs.create`)
- [x] 2.4 Add messaging protocol test for `openSettings` in `src/infra/messaging/messaging.test.ts`

## 3. Update sidepanel trigger

- [x] 3.1 Replace `chrome.runtime.openOptionsPage()` with `void sendMessage('openSettings')` in `handleOpenSettings()` in `src/entrypoints/sidepanel/App.tsx`

## 4. Fix existing tests

- [x] 4.1 Update import paths in `src/entrypoints/settings/options-page.test.ts` and `src/entrypoints/settings/options.test.ts` (files moved with the directory rename)
- [x] 4.2 Run full test suite (`bun test`) and fix any broken references from the entrypoint rename

## 5. Verify

- [x] 5.1 Build the extension (`wxt build`) and confirm `settings.html` exists in output, no `options_page`/`options_ui` in `manifest.json`
- [x] 5.2 Run `bun test` — all tests pass
