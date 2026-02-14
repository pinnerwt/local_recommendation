## Context

The extension uses WXT's built-in `options` entrypoint at `src/entrypoints/options/`, which registers as Chrome's native options page in the manifest (`options_ui`). Users access settings through Chrome's extension menu or `chrome.runtime.openOptionsPage()` (called from the sidepanel gear icon). The settings UI is a React app with 7 collapsible sections.

The existing `openBackgroundTab` RPC handler creates tabs with `active: false` but validates for `http://`/`https://` URLs only — it cannot open `chrome-extension://` URLs.

## Goals / Non-Goals

**Goals:**
- Settings open as a regular extension tab in the background (no focus steal)
- Reuse existing settings tab if already open instead of creating duplicates
- Zero changes to the settings UI itself — only the access mechanism changes
- Clean removal of Chrome's options page from the manifest

**Non-Goals:**
- Redesigning the settings UI
- Adding keyboard shortcuts or context menu triggers for settings
- Supporting `chrome.runtime.openOptionsPage()` as a fallback

## Decisions

### 1. Rename `entrypoints/options/` → `entrypoints/settings/`

**Rationale**: WXT auto-detects entrypoint type by directory name. Any name that isn't a reserved name (`options`, `popup`, `background`, etc.) becomes an `unlisted-page`. Renaming from `options/` to `settings/` is the only change needed — WXT will:
- Build it to `settings.html` at the output root
- Exclude it from `manifest.json` (no `options_ui` entry)
- Keep the same React build pipeline

**Alternative considered**: Create a separate `settings/` directory and import `App` from a shared location. Rejected — unnecessary indirection; the entire directory can just move.

### 2. Add dedicated `openSettings` message instead of extending `openBackgroundTab`

**Rationale**: The existing `openBackgroundTab` handler validates for `http://`/`https://` URLs and is a general-purpose utility. Settings tab opening has additional logic (tab deduplication) and uses `chrome.runtime.getURL()`. A dedicated handler keeps concerns separated.

**Contract change** in `src/infra/messaging/contracts.ts`:
```typescript
// Add to ProtocolMap
openSettings(): void;
```

**Handler logic** in `src/entrypoints/background/handlers.ts`:
```typescript
register('openSettings', async () => {
  const settingsUrl = chrome.runtime.getURL('/settings.html');
  const tabs = await chrome.tabs.query({ url: settingsUrl });
  if (tabs[0]?.id) {
    await chrome.tabs.update(tabs[0].id, { active: true });
  } else {
    await chrome.tabs.create({ url: settingsUrl, active: false });
  }
});
```

Note: When a settings tab already exists, we **do** activate it (`active: true`) since the user explicitly requested it. Only the initial open from the gear icon is non-intrusive.

**Alternative considered**: Extend `openBackgroundTab` to accept `chrome-extension://` URLs. Rejected — mixing general tab opening with settings-specific dedup logic would complicate the handler.

### 3. Sidepanel sends RPC message instead of calling Chrome API directly

**Current** (`src/entrypoints/sidepanel/App.tsx`):
```typescript
function handleOpenSettings() {
  chrome.runtime.openOptionsPage();
}
```

**New**:
```typescript
function handleOpenSettings() {
  void sendMessage('openSettings');
}
```

**Rationale**: The sidepanel shouldn't need `tabs` permission awareness or know the settings URL. Delegating to the background worker via RPC keeps the architecture consistent with how `openBackgroundTab` already works.

## Risks / Trade-offs

**[Risk] Users who bookmarked `chrome-extension://{id}/options.html` lose access** → Low impact. Extension options pages are rarely bookmarked. The old URL will 404 after the change. No migration path needed.

**[Risk] Tab dedup query may not match if URL has query params or hash** → `chrome.tabs.query({ url })` matches the base URL. Since settings.html has no routing, this is safe.

**[Trade-off] Losing `chrome.runtime.openOptionsPage()` removes Chrome's native "Options" context menu on the extension icon** → Acceptable. The sidepanel gear icon is the primary access point. Users can still find settings via the sidepanel.

## Open Questions

_None — the scope is narrow and well-understood._
