## Context

The extension is branded "Web Algorithm" but the product name is "This Is All You Need" (matching the landing page at thisisallyouneed.com). The icon-toggle system in `icon-toggle.ts` references four PNG assets (`/icons/active-{16,32}.png`, `/icons/inactive-{16,32}.png`) and the notification system references `/icon/48.png` — none of which exist. The background service worker (`defineBackground()` in `src/entrypoints/background/index.ts`) registers and runs, but `chrome.action.setIcon()` calls fail silently because the assets are missing.

The source SVG is `landing_page/favicon.svg` — a 512×512 double-rounded-rectangle design with `#64e1d7` teal stroke and Gaussian blur glow filter, on a transparent background.

WXT uses a `public/` directory (default: `<rootDir>/public/`, configurable via `publicDir`) to serve static assets. Files placed there are copied verbatim to the build output and accessible at runtime with a leading `/` path. Since `srcDir` is `"src"` but `publicDir` is not overridden, the public directory is `<rootDir>/public/`.

## Goals / Non-Goals

**Goals:**
- Rename extension to "This Is All You Need" in all user-facing locations
- Provide PNG icon assets at all required sizes so toolbar icons, notifications, and Chrome Web Store listing work correctly
- Use the landing page favicon SVG as the single source of truth for icon design
- Support two color variants: active (teal `#64e1d7`) and inactive (gray `#6b7280`)
- Ensure icon paths in code match actual asset locations

**Non-Goals:**
- Redesigning the icon shape or adding new visual elements
- Automated SVG→PNG build pipeline (pre-generated PNGs committed to repo is sufficient for 8 static files)
- Changing the landing page favicon or its handling
- Modifying icon-toggle behavior or domain whitelist logic

## Decisions

### 1. Commit pre-generated PNGs rather than adding a build-time conversion step

**Chosen**: Commit 8 PNG files directly to `public/icons/`.

**Alternatives considered**:
- **Build-time script with `sharp`**: Adds a devDependency and a `prebuild` script. Overkill for 8 static images that change ~never. Adds CI complexity.
- **Build-time with `bun:canvas`**: Bun's canvas support is experimental. Not production-reliable.

**Rationale**: The icon design is stable (matches the landing page). There's no dynamic generation need. 8 small PNG files (~1-5KB each) are trivially small. A script can be created ad-hoc if the design ever changes, but doesn't need to live in the build pipeline.

### 2. Asset directory: `public/icons/` at project root

**Chosen**: `<rootDir>/public/icons/` with flat naming: `active-16.png`, `active-32.png`, `active-48.png`, `active-128.png`, `inactive-16.png`, `inactive-32.png`, `inactive-48.png`, `inactive-128.png`.

**Rationale**: WXT's default `publicDir` is `<rootDir>/public/`. Files here are copied to the output root. The existing `icon-toggle.ts` already expects paths like `/icons/active-16.png` — this matches exactly. No code changes needed for the toggle paths.

### 3. Default manifest icon uses the active variant

**Chosen**: Set `manifest.icons` in `wxt.config.ts` to point to the active (teal) icons at 16, 32, 48, 128.

**Rationale**: The default icon appears in `chrome://extensions`, toolbar (before any tab is active), and the Chrome Web Store. Teal is the brand color and more visually distinctive than gray.

### 4. Update notification icon path to match new asset layout

**Chosen**: Change notification `iconUrl` from `/icon/48.png` to `/icons/active-48.png`.

**Rationale**: Notifications should always use the brand color. The old path `/icon/48.png` doesn't exist; the new path reuses an asset that serves double duty (manifest icon + notification icon).

### 5. Icon generation approach: color-swap the SVG stroke, render to canvas, export PNG

The favicon SVG uses `stroke="#64e1d7"` on two `<rect>` elements. To produce the inactive variant:
- Replace `#64e1d7` with `#6b7280` (Tailwind gray-500, matching the badge color already used in the popup for "Inactive" state)
- Render at target sizes
- Export as PNG with transparent background

This can be done with any SVG→PNG tool (Inkscape CLI, sharp, a one-off script, or even a browser canvas). The specific tool doesn't matter since the output is committed.

### 6. Include 48px and 128px sizes beyond what icon-toggle currently uses

**Chosen**: Generate all 4 sizes (16, 32, 48, 128) in both variants.

**Rationale**: 
- 16/32: Used by `icon-toggle.ts` for `chrome.action.setIcon()`
- 48: Used for notifications (`iconUrl`) and Chrome extension management page
- 128: Required for Chrome Web Store listing and install dialog

The `icon-toggle.ts` constants only reference 16/32 today, which is fine — Chrome selects the best size from available icons. But the manifest `icons` field should declare all four.

## Risks / Trade-offs

**[Risk] SVG filter (Gaussian blur glow) may not render cleanly at 16px** → At 16px, the blur effect becomes noise. Mitigation: visually verify the 16px output; if the glow is illegible, generate 16px icons from a simplified SVG without the blur filter. The double-rect shape alone is distinctive enough.

**[Risk] Committed PNGs drift from SVG source** → If someone changes the SVG without regenerating PNGs, they'll be out of sync. Mitigation: Document the generation process in a comment or README note. Low risk since icon changes are rare.

**[Trade-off] No automated pipeline means manual regeneration** → Accepted. The alternative (sharp dependency + prebuild script) adds permanent CI cost for a one-time benefit. If icon changes become frequent, revisit Decision #1.
