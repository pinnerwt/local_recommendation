## Why

The extension is still branded as "Web Algorithm" everywhere — manifest, popup, options HTML titles. It needs to be renamed to "This Is All You Need". More critically, the icon-toggle system references PNG icon assets (`/icons/active-16.png`, `/icons/inactive-16.png`, etc.) and notification icon (`/icon/48.png`) that do not exist anywhere in the project. This causes silent runtime failures: the service worker registers and runs, but `chrome.action.setIcon()` calls fail, and notifications lack an icon. The favicon SVG from the landing page (`landing_page/favicon.svg`) should be the source-of-truth for all extension icons, with color variants for active/inactive status.

## What Changes

- Rename extension from "Web Algorithm" to "This Is All You Need" in manifest (`wxt.config.ts`), popup title, popup heading, and options title
- Generate PNG icon assets from `landing_page/favicon.svg` at required sizes (16, 32, 48, 128) in two color variants:
  - **Active** (`#64e1d7` teal — the existing SVG color) for whitelisted domains
  - **Inactive** (muted gray, e.g. `#6b7280`) for non-whitelisted domains
- Place icons in the WXT public directory (`src/public/icons/`) so they're available at runtime
- Add a default extension icon to the manifest so Chrome shows the correct icon in `chrome://extensions` and the toolbar
- Verify that `icon-toggle.ts` icon paths align with the generated asset paths

## Capabilities

### New Capabilities
- `extension-icons`: Generation and placement of SVG-derived PNG icon assets (active/inactive variants at 16, 32, 48, 128 px) for toolbar, notifications, and Chrome Web Store

### Modified Capabilities
- `extension-core`: Rename from "Web Algorithm" to "This Is All You Need" in manifest, popup, and options; add default icon paths to manifest; ensure icon-toggle paths match actual asset locations

## Impact

- **`wxt.config.ts`**: Manifest name, description, and `icons` field
- **`src/entrypoints/popup/App.tsx`**: Title text
- **`src/entrypoints/popup/index.html`**: `<title>` tag
- **`src/entrypoints/options/index.html`**: `<title>` tag
- **`src/entrypoints/background/icon-toggle.ts`**: Verify/update icon path constants
- **`src/entrypoints/background/index.ts`**: Verify notification `iconUrl` path
- **`src/public/icons/`**: New directory with generated PNG assets
- **`landing_page/favicon.svg`**: Read-only source; no changes
