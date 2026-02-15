## Context

The sidepanel chat uses Chrome runtime ports for streaming (`createStreamPort` / `handleStreamPorts` in `src/infra/messaging/rpc.ts`). The sidepanel creates a port named `browser-agent-stream`, sends `{ messages, featureId }`, and expects `StreamMessage` objects (`{ type: 'chunk'|'done'|'error', data? }`) back.

The background script (`src/entrypoints/background/index.ts`) calls `registerMessageHandlers()` which sets up all RPC-style request/response handlers, but never registers a port listener for `browser-agent-stream`. The `handleStreamPorts` utility exists and is tested, but is never invoked.

The `OpenAiCompatibleClient.streamCompletion(request, callbacks)` in `src/infra/llm/client.ts` already supports streaming with `onChunk`/`onDone`/`onError` callbacks. All the pieces exist — they just need to be connected.

## Goals / Non-Goals

**Goals:**

- Wire the `browser-agent-stream` port in the background to the LLM streaming client so chat messages get responses
- Cancel in-flight LLM requests when the sidepanel port disconnects
- Propagate LLM errors (invalid config, network failure, API errors) as `{ type: 'error' }` messages to the sidepanel
- Keep the fix minimal and follow existing patterns (`registerMessageHandlers` DI style, co-located tests)

**Non-Goals:**

- Refactoring the existing RPC `requestCompletion` handler or `activeStreams` map — those serve a different code path (non-chat completions)
- Adding system prompts, page content injection, or tool calling to the agent — the current flow sends raw chat history to the LLM, and we preserve that
- Changing the sidepanel `createStreamPort` or `chat-controller.ts` — the client side is already correct
- Retry logic or reconnection — out of scope for this fix

## Decisions

### 1. New `registerStreamHandler()` function in `handlers.ts`

**Decision**: Add a new exported function `registerStreamHandler(deps)` in `src/entrypoints/background/handlers.ts`, called from `background/index.ts` alongside `registerMessageHandlers()`.

**Rationale**: Follows the existing DI pattern. `registerMessageHandlers` accepts a `BackgroundHandlerDeps` object for testability. The stream handler will accept a `StreamHandlerDeps` with `getLlmConfig` and an overridable client factory, making it fully unit-testable with the same mock patterns used in `handlers.test.ts`.

**Alternative considered**: Inlining the handler in `background/index.ts`. Rejected because it would be the only handler logic in `index.ts` and would be harder to test.

### 2. Direct `OpenAiCompatibleClient` instantiation per request

**Decision**: Create a new `OpenAiCompatibleClient` inside the port message handler for each incoming request, using `getLlmConfig()` to fetch the latest config.

**Rationale**: This matches the existing pattern in `createBackgroundHandlerDeps().streamCompletion` (handlers.ts lines 312-327) which creates a new client per request. Fetching config per-request means settings changes (API key, URL, model) take effect immediately without requiring a background restart.

**Alternative considered**: Singleton client cached at registration time. Rejected because config changes wouldn't take effect until extension reload.

### 3. Port `onDisconnect` cancels the stream

**Decision**: Register a `port.onDisconnect.addListener()` inside the stream handler that calls `session.cancel()` to abort the in-flight fetch.

**Rationale**: When the user closes the sidepanel or navigates away, the port disconnects. Without cancellation, the LLM fetch would continue consuming tokens and bandwidth. `OpenAiCompatibleClient.streamCompletion` already returns a `StreamSession` with `cancel()` backed by `AbortController.abort()`.

### 4. Validate LLM config before streaming

**Decision**: Call `validateLlmConfig(config)` before creating the client. If invalid, immediately send `{ type: 'error', data: 'LLM not configured...' }` and `{ type: 'done' }` through the port.

**Rationale**: The most common failure mode for new users is not having configured their LLM provider. A clear error message is better than a cryptic network error or silent hang. `validateLlmConfig` already exists in `client.ts`.

### 5. Set `stream: true` in the handler, not the sidepanel

**Decision**: The stream port handler will add `stream: true` to the `CompletionRequest` before passing it to the LLM client, since the sidepanel currently sends `{ messages, featureId }` without an explicit `stream` flag.

**Rationale**: The port-based transport *is* the streaming mechanism. Adding `stream: true` at the handler level makes the contract clear: if you connect to the stream port, you get streaming. The sidepanel shouldn't need to redundantly declare it.

## Risks / Trade-offs

**[Risk] Config fetch failure** → The `getLlmConfig()` call could throw (e.g. storage corruption). Mitigation: wrap in try/catch, send error through port.

**[Risk] Multiple messages on same port** → If the sidepanel somehow sends multiple messages on one port connection, each would spawn an independent LLM stream. Mitigation: acceptable for now — the chat controller creates a new port per `sendMessage()` call, so this shouldn't happen in practice. Could add a guard later if needed.

**[Trade-off] No token tracking for stream port** → The existing `requestCompletion` RPC handler records `TokenUsage` after completion. The stream port handler won't do this initially. Adding it would require accumulating the full response and counting tokens after `onDone`. This can be added as a follow-up.
