## 1. Tests for stream port handler

- [x] 1.1 Add `StreamHandlerDeps` interface and `registerStreamHandler` stub to `src/entrypoints/background/handlers.ts` (export the interface and an empty function so tests compile)
- [x] 1.2 Write tests in `src/entrypoints/background/handlers.test.ts` for the stream handler: port receives `{ messages, featureId }`, handler calls `streamCompletion` with `stream: true`, chunks are forwarded via `port.postMessage({ type: 'chunk', data })`, done sends `{ type: 'done' }`
- [x] 1.3 Write test: when `validateLlmConfig` returns false, handler sends `{ type: 'error', data: 'LLM not configured...' }` and `{ type: 'done' }` without calling `streamCompletion`
- [x] 1.4 Write test: when `streamCompletion` `onError` fires, handler sends `{ type: 'error', data: <message> }` through the port
- [x] 1.5 Write test: when port disconnects (`port.onDisconnect`), the stream session's `cancel()` is called

## 2. Implement stream port handler

- [x] 2.1 Define `StreamHandlerDeps` interface in `handlers.ts` with `getLlmConfig`, `handleStreamPorts` (from rpc.ts), and optional `createClient` factory for test injection
- [x] 2.2 Implement `registerStreamHandler(deps)` in `handlers.ts`: call `deps.handleStreamPorts('browser-agent-stream', handler)` where the handler fetches config, validates it, creates the client, calls `streamCompletion` with callbacks wired to `port.postMessage`, and registers `port.onDisconnect` to cancel
- [x] 2.3 Add `createStreamHandlerDeps()` factory in `handlers.ts` that wires real dependencies (mirrors `createBackgroundHandlerDeps` pattern)
- [x] 2.4 Verify all tests from group 1 pass (`bun test src/entrypoints/background/handlers.test.ts`)

## 3. Wire into background script

- [x] 3.1 Import `registerStreamHandler` and `createStreamHandlerDeps` in `src/entrypoints/background/index.ts`
- [x] 3.2 Call `registerStreamHandler(createStreamHandlerDeps())` after `registerMessageHandlers()` in the `defineBackground` block
- [x] 3.3 Run full test suite (`bun test`) to ensure no regressions
