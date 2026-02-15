## Why

The browser agent sidebar chat is completely non-functional — when a user sends any message (e.g. "Summarize this page"), the agent never replies. The sidepanel creates a Chrome runtime port named `browser-agent-stream` and sends the conversation over it, but the background script never registers a listener for that port. Messages go into the void: no chunks arrive, no done signal fires, no error is surfaced. The UI shows an empty assistant bubble with an infinite pulsing dot.

## What Changes

- **Register a stream port handler** in the background script that listens for `browser-agent-stream` port connections, receives the `CompletionRequest` payload, creates an LLM streaming session, and pipes `onChunk`/`onDone`/`onError` callbacks back through the port as `StreamMessage` objects.
- **Add port disconnect handling** so that when the sidepanel disconnects (user closes panel, navigates away), the in-flight LLM request is cancelled and resources are cleaned up.
- **Add stream error propagation** so that LLM failures (invalid config, network errors, bad API key) are sent back as `{ type: 'error', data: message }` and rendered in the chat UI instead of silently hanging.

## Capabilities

### New Capabilities

_(none — no new user-facing capabilities are introduced)_

### Modified Capabilities

- `browser-agent`: Adding requirements for stream port lifecycle management — the existing "LLM streaming for long responses" scenario specifies *what* should happen but not the failure/disconnect modes. Adding scenarios for: background must handle port connections, port disconnect must cancel in-flight requests, LLM errors must propagate to the chat UI.

## Impact

- **`src/entrypoints/background/index.ts`** — Must call `handleStreamPorts()` during initialization
- **`src/entrypoints/background/handlers.ts`** — Must export a stream port handler that creates the LLM streaming session and pipes results back through the port
- **`src/infra/messaging/rpc.ts`** — `createStreamPort` may need a `port.onDisconnect` handler for cleanup
- **Tests** — New tests for the stream port handler wiring and error/disconnect scenarios
- **No API or dependency changes** — all plumbing (`handleStreamPorts`, `OpenAiCompatibleClient.streamCompletion`, `StreamMessage` types) already exists
