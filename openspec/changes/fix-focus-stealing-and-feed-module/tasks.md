## 1. Messaging Contract — `openBackgroundTab` RPC

- [x] 1.1 Write test: `sendMessage('openBackgroundTab', { url })` type exists in `ProtocolMap` (messaging.test.ts)
- [x] 1.2 Write test: handler calls `chrome.tabs.create` with `{ url, active: false }` (handlers.test.ts)
- [x] 1.3 Write test: handler ignores empty/malformed URL without throwing (handlers.test.ts)
- [x] 1.4 Add `openBackgroundTab(data: { url: string }): void` to `ProtocolMap` in `src/infra/messaging/contracts.ts`
- [x] 1.5 Register `onMessage('openBackgroundTab', ...)` handler in `src/entrypoints/background/handlers.ts` that calls `chrome.tabs.create({ url, active: false })`
- [x] 1.6 Add URL validation guard (skip if empty or missing protocol)

## 2. Temporal Routines — `active: false` Fix

- [x] 2.1 Write test: `openTab` mock verifies the background wiring passes `active: false` (background-wiring.test.ts)
- [x] 2.2 Change `chrome.tabs.create({ url })` to `chrome.tabs.create({ url, active: false })` in `src/entrypoints/background/index.ts:82`
- [x] 2.3 Run temporal-routines tests: `bun test src/features/temporal-routines/`

## 3. Predictive Pre-load — Background Tab Navigation

- [x] 3.1 Write test: `onNavigate` callback calls `sendMessage('openBackgroundTab', { url })` instead of `window.location.assign` (predictive-preload.test.ts)
- [x] 3.2 Change `onNavigate` in `src/features/predictive-preload/index.ts:188-189` from `window.location.assign(url)` to `void sendMessage('openBackgroundTab', { url })`
- [x] 3.3 Run predictive-preload tests: `bun test src/features/predictive-preload/`

## 4. Discovery Feed — Background Tab Navigation

- [x] 4.1 Write test: `handleClick` calls `sendMessage('openBackgroundTab', { url })` instead of setting `window.location.href` (newtab.test.ts)
- [x] 4.2 Change `handleClick` in `src/entrypoints/newtab/App.tsx:59` from `window.location.href = item.url` to `void sendMessage('openBackgroundTab', { url: item.url })`
- [x] 4.3 Run newtab tests: `bun test src/entrypoints/newtab/`

## 5. Discovery Feed Module — Proper Mount/Unmount Lifecycle

- [x] 5.1 Write test: `mount()` sets `mounted` flag and dispatches `discovery-feed:mount` event (discovery-feed.test.ts)
- [x] 5.2 Write test: `unmount()` clears `mounted` flag and dispatches `discovery-feed:unmount` event
- [x] 5.3 Write test: double `mount()` is idempotent (no duplicate event)
- [x] 5.4 Write test: `unmount()` on non-mounted module is a no-op (no error, no event)
- [x] 5.5 Implement stateful mount/unmount in `src/features/discovery-feed/index.ts` with `mounted` tracking
- [x] 5.6 Run discovery-feed tests: `bun test src/features/discovery-feed/`

## 6. Integration Verification

- [x] 6.1 Run full test suite: `bun test`
- [x] 6.2 Run build: `bun run build`
- [x] 6.3 Verify no new LSP diagnostics on changed files
