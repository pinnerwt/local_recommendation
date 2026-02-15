## 1. Generate Icon Assets

- [x] 1.1 Create a one-off script (`scripts/generate-icons.ts`) that reads `landing_page/favicon.svg`, produces two color variants (teal `#64e1d7` for active, gray `#6b7280` for inactive), and exports PNGs at 16, 32, 48, 128 px
- [x] 1.2 Run the script to generate 8 PNG files into `public/icons/`: `active-16.png`, `active-32.png`, `active-48.png`, `active-128.png`, `inactive-16.png`, `inactive-32.png`, `inactive-48.png`, `inactive-128.png`
- [x] 1.3 Visually verify the 16px icons are legible (blur glow may degrade at small sizes — simplify SVG if needed)

## 2. Rename Extension

- [x] 2.1 Update `wxt.config.ts`: change `manifest.name` from `"Web Algorithm"` to `"This Is All You Need"`
- [x] 2.2 Update `wxt.config.ts`: change `manifest.description` to match the landing page branding (AI-powered browsing copilot)
- [x] 2.3 Update `src/entrypoints/popup/index.html`: change `<title>` from `"Web Algorithm"` to `"This Is All You Need"`
- [x] 2.4 Update `src/entrypoints/popup/App.tsx`: change the `<h2>` heading text from `"Web Algorithm"` to `"This Is All You Need"`
- [x] 2.5 Update `src/entrypoints/options/index.html`: change `<title>` from `"Web Algorithm Settings"` to `"This Is All You Need Settings"`

## 3. Configure Manifest Icons

- [x] 3.1 Add `manifest.icons` to `wxt.config.ts` mapping sizes 16, 32, 48, 128 to `/icons/active-16.png` through `/icons/active-128.png`

## 4. Fix Notification Icon Path

- [x] 4.1 Update `src/entrypoints/background/index.ts`: change notification `iconUrl` from `'/icon/48.png'` to `'/icons/active-48.png'`

## 5. Verify Icon Toggle Paths

- [x] 5.1 Confirm `ACTIVE_ICON` in `src/entrypoints/background/icon-toggle.ts` references `/icons/active-16.png` and `/icons/active-32.png` (already correct — no change needed unless paths diverged)
- [x] 5.2 Confirm `INACTIVE_ICON` in `src/entrypoints/background/icon-toggle.ts` references `/icons/inactive-16.png` and `/icons/inactive-32.png` (already correct — no change needed unless paths diverged)

## 6. Test and Build

- [x] 6.1 Run `bun test` — ensure existing background and icon-toggle tests pass
- [x] 6.2 Run `wxt build` — ensure build succeeds and output manifest contains correct name, description, and icons
- [x] 6.3 Verify the built manifest at `.output/chrome-mv3/manifest.json` includes the `icons` field with all four sizes
