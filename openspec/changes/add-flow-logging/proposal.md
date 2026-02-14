## Why

The extension has zero logging infrastructure — every `catch` block silently swallows errors (`catch {}`), there are no `console.log` statements anywhere, and no debug utilities exist. When something fails during the content script bootstrap, feature activation, sidebar domain resolution, or LLM streaming, there is no way to know what happened or at which stage the flow stopped. This makes debugging in production and during development extremely difficult.

## What Changes

- Introduce a structured logger utility (`src/infra/logging/`) with severity levels (`debug`, `info`, `warn`, `error`), component tags (e.g., `[content:bootstrap]`, `[bg:stream]`, `[sidebar:domain]`), and timestamps
- Add a debug mode toggle in the settings page to control log output visibility
- Instrument the content script bootstrap flow: domain whitelist check → mute check → shadow root mount → toggle fetch → subscription fetch → toggle merge → feature registration → feature activation → signal collector start
- Instrument the feature registry lifecycle: `register()`, `shouldActivate()` result, `mount()`, `unmount()`, per-feature activation/skip decisions
- Instrument sidebar state transitions: domain state loading/resolution/error, chat session load, stream start/chunk/done/error, tab switch refresh, visibility change refresh
- Instrument background service worker: message handler dispatch (which message type, from where), stream port connect/disconnect, alarm triggers, subscription refresh attempts/results, LLM config validation
- Replace all silent `catch {}` blocks with `catch (e) { logger.error(component, 'context', e) }` to surface previously swallowed errors
- Optionally persist recent logs to `chrome.storage.session` for post-mortem inspection

## Capabilities

### New Capabilities
- `flow-logging`: Structured logging utility with severity levels, component-scoped tags, debug mode toggle, and optional session storage persistence. Provides the `Logger` API consumed by all extension components.

### Modified Capabilities
- `extension-core`: Content script bootstrap and background service worker SHALL log state transitions at each stage, and SHALL replace silent `catch {}` blocks with error logging.
- `browser-agent`: Side panel chat controller and LLM streaming SHALL log stream lifecycle events (connect, chunk count, done, error, disconnect).
- `settings-page`: Settings page SHALL expose a debug mode toggle that enables/disables log output.

## Impact

- **Code**: Touches `src/infra/` (new logging module), `src/entrypoints/content/` (bootstrap instrumentation), `src/entrypoints/background/` (handler + stream logging), `src/entrypoints/sidepanel/` (domain + chat logging), `src/entrypoints/settings/` (debug toggle), and all 8 feature modules in `src/features/` (mount/unmount logging)
- **APIs**: No public API changes. Logger is internal infrastructure.
- **Dependencies**: None — uses only `console` and `chrome.storage.session`
- **Performance**: Logger is gated behind a debug flag; when disabled, logging calls short-circuit immediately with negligible overhead
