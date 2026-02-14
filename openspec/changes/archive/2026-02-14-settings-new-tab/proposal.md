## Why

The extension currently uses WXT's built-in `options` entrypoint, which registers as Chrome's native options page. This means settings open through Chrome's `chrome://extensions` UI or `chrome.runtime.openOptionsPage()` — both of which may steal focus or feel disconnected from the extension experience. Opening settings as a regular tab (via `chrome.tabs.create`) gives us full control over the navigation, avoids focus-stealing (using the existing `openBackgroundTab` pattern), and provides a more consistent UX.

## What Changes

- **BREAKING**: Remove the `src/entrypoints/options/` WXT entrypoint (options page registration disappears from the manifest)
- Add a new WXT unlisted-page entrypoint at `src/entrypoints/settings.html` + `src/entrypoints/settings/` that renders the same React settings app
- Replace `chrome.runtime.openOptionsPage()` in the sidepanel gear-icon handler with a message to open the settings tab in the background (no focus steal)
- Add a background message handler (or reuse `openBackgroundTab`) to open the settings page URL as `chrome.runtime.getURL('settings.html')`

## Capabilities

### New Capabilities

_None — no new behavioral capability is introduced. The settings UI itself is unchanged._

### Modified Capabilities

- `settings-page`: The access mechanism changes from Chrome's native options page to a regular extension tab opened in the background. The gear-icon trigger in the sidepanel now uses `chrome.tabs.create` instead of `chrome.runtime.openOptionsPage()`.

## Impact

- **Entrypoints**: `src/entrypoints/options/` removed, `src/entrypoints/settings/` added (same React components, different WXT entrypoint type)
- **Sidepanel**: `handleOpenSettings()` in `src/entrypoints/sidepanel/App.tsx` changes from `openOptionsPage()` to sending an RPC message
- **Background**: May need a new or updated handler to open the settings tab without stealing focus
- **Manifest**: `options_page` / `options_ui` entry removed; no new permissions required (`tabs` already granted)
- **Tests**: `options-page.test.ts` and `options.test.ts` need path/entrypoint updates
- **Existing specs**: `settings-page/spec.md` requirement "Gear icon opens options page" scenario needs updating
