## Context

The extension currently has zero observability. There are 35 silent `catch {}` blocks across 19 source files. When something fails — domain whitelist lookup, LLM streaming, feature activation, subscription refresh — the error is swallowed and the user sees nothing. The debugging guide explicitly calls this out.

The codebase follows a clean `src/infra/` infrastructure pattern with factory functions (`createChatController`, `createStreamPort`), `storage.defineItem()` for persistence, and getter/setter wrappers in `state-store.ts`. The logger design must fit these conventions.

## Goals / Non-Goals

**Goals:**
- Provide a zero-config logger that any module can import and use in one line
- Tag every log entry with component name, severity, and timestamp
- Gate all output behind a debug mode toggle so production users see nothing
- Replace all 35 silent `catch {}` blocks with error logging
- Instrument key state transitions across content script, background, sidebar, and features
- Optionally persist recent logs to session storage for post-mortem inspection

**Non-Goals:**
- Custom devtools panel or log viewer UI (future work)
- Remote log aggregation or telemetry
- Per-component log level filtering (global toggle is sufficient for v1)
- Modifying any public APIs, function signatures, or message protocol
- Performance profiling or timing instrumentation

## Decisions

### 1. Factory function API, not a class

```typescript
// src/infra/logging/logger.ts
const log = createLogger('content:bootstrap');
log.debug('checking domain whitelist', { domain });
log.info('features activated', { count: 3 });
log.warn('subscription cache expired');
log.error('failed to fetch toggles', error);
```

**Rationale:** The codebase uses factory functions everywhere (`createChatController`, `createStreamPort`, `createUpNextBubbleController`). A class-based `new Logger()` would be inconsistent. The factory returns a frozen object with `debug`, `info`, `warn`, `error` methods — each pre-bound to the component tag.

**Alternative considered:** Singleton logger with `logger.debug('component', ...)`. Rejected because it pushes component naming to every call site, which is error-prone and verbose.

### 2. In-memory cached debug flag, not async-per-call

The logger reads `local:debugMode` once at initialization and watches for changes via `storage.watch()`. Each log call checks an in-memory boolean — no async storage read.

```typescript
let debugEnabled = false;
debugModeItem.watch((newVal) => { debugEnabled = newVal; });
```

**Rationale:** Log calls happen in hot paths (message handlers, stream chunks). An async `await storage.get()` per call would be unacceptable. The WXT `watch()` API keeps the flag synchronized with near-zero overhead.

**Alternative considered:** Environment variable at build time. Rejected because the user needs to toggle at runtime from the settings page without rebuilding.

### 3. Console output with structured prefix

```
[DEBUG 14:32:05.123 content:bootstrap] checking domain whitelist {"domain":"example.com"}
[ERROR 14:32:05.456 bg:stream] stream failed Error: network timeout
```

Severity maps to console methods: `debug` → `console.debug`, `info` → `console.log`, `warn` → `console.warn`, `error` → `console.error`.

**Rationale:** Chrome DevTools natively filters by console level. Structured JSON would be harder to scan visually. The prefix format `[LEVEL HH:MM:SS.mmm component]` gives immediate context.

**Alternative considered:** Full JSON structured logs. Rejected for v1 — console readability matters more than machine parsing for developer debugging.

### 4. Error-level logs always emit, regardless of debug flag

`log.error()` calls always write to console, even when debug mode is off. This ensures critical failures are never completely invisible.

**Rationale:** The current state (all errors swallowed) is the worst case. Even if debug mode is off, `console.error` entries are visible in DevTools when users file bug reports.

**Alternative considered:** All levels gated behind debug flag. Rejected because swallowing errors is the exact problem we're solving.

### 5. Session storage ring buffer for log persistence

Store the last 500 log entries in `session:debugLogs` as a ring buffer. Each entry is `{ level, component, message, data?, timestamp }`. Session storage auto-clears when the browser closes.

**Rationale:** Enables post-mortem debugging — if a user reports an issue, the logs from that session are available even if the DevTools console was cleared. Session storage (vs local) prevents unbounded growth.

**Alternative considered:** Local storage with TTL-based cleanup. Rejected — session scope is sufficient for debugging and avoids storage management complexity.

### 6. Component tag convention

Tags follow the pattern `layer:module` using these layers:

| Layer | Components |
|-------|-----------|
| `content` | `content:bootstrap`, `content:registry` |
| `bg` | `bg:handlers`, `bg:stream`, `bg:alarms`, `bg:icons` |
| `sidebar` | `sidebar:domain`, `sidebar:chat`, `sidebar:stream` |
| `feature` | `feature:predictive-preload`, `feature:web-summaries`, etc. |
| `settings` | `settings:page`, `settings:section` |
| `infra` | `infra:llm`, `infra:storage`, `infra:subscription` |

**Rationale:** Two-level tags let you filter by layer (`bg:*`) or by specific module. Matches the existing directory structure for easy mental mapping.

### 7. Debug mode toggle in settings

Add `local:debugMode` to `settings.ts` with `fallback: false`. Expose via `state-store.ts` as `getDebugMode()` / `setDebugMode()`. Surface in the settings page under a new "Developer" section.

**Rationale:** Follows the exact same pattern as every other setting (`breathingLightEnabled`, `featureToggles`, etc.). No architectural novelty — just another storage item.

### 8. Instrumentation via direct import, no dependency injection

Most modules directly import `createLogger` and create a module-level logger. No DI wiring needed.

```typescript
// In any file
import { createLogger } from '../../infra/logging/logger.ts';
const log = createLogger('feature:web-summaries');
```

**Rationale:** The 35 catch blocks and state transitions are scattered across 19+ files. Threading a logger through DI for every module would be a massive refactor. Direct import is pragmatic and the logger has no side effects worth mocking in most tests (it writes to console).

**Alternative considered:** Inject logger via `BootstrapDeps` and `BackgroundHandlerDeps`. Rejected for v1 — disproportionate effort vs. benefit. Features that need testable logging can accept an optional logger in their deps interface.

## Risks / Trade-offs

**[Storage quota]** → Session storage has a 10MB limit. Ring buffer capped at 500 entries (~100KB) stays well within bounds.

**[Performance in hot paths]** → In-memory boolean check per log call. Measured overhead: one boolean comparison + one function call that short-circuits. Negligible compared to actual work (DOM manipulation, network calls).

**[Noisy console when debug enabled]** → Component tags enable DevTools filtering. Users can type `content:` or `bg:` in the console filter to narrow output. This is a feature, not a bug — the whole point is visibility.

**[Migration of catch blocks]** → 35 blocks across 19 files is a wide surface. Each must be touched carefully to add the error parameter without changing existing behavior. Low-risk since we're only adding logging, not changing control flow.

**[Log.error always-on may surprise users]** → Only fires on actual errors (previously swallowed). If errors are frequent enough to be noisy, that itself is a signal worth surfacing.
