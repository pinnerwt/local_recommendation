## ADDED Requirements

### Requirement: Extension icon assets exist at required sizes and variants
The extension SHALL include pre-generated PNG icon assets derived from `landing_page/favicon.svg` in two color variants (active and inactive) at four sizes each.

#### Scenario: Active icon assets present
- **WHEN** the extension is built
- **THEN** the following files SHALL exist in `public/icons/`: `active-16.png`, `active-32.png`, `active-48.png`, `active-128.png`
- **THEN** each file SHALL be a PNG with transparent background
- **THEN** each file SHALL render the double-rounded-rectangle shape from `landing_page/favicon.svg` with stroke color `#64e1d7` (teal)

#### Scenario: Inactive icon assets present
- **WHEN** the extension is built
- **THEN** the following files SHALL exist in `public/icons/`: `inactive-16.png`, `inactive-32.png`, `inactive-48.png`, `inactive-128.png`
- **THEN** each file SHALL be a PNG with transparent background
- **THEN** each file SHALL render the double-rounded-rectangle shape from `landing_page/favicon.svg` with stroke color `#6b7280` (gray)

#### Scenario: Icon dimensions match filename
- **WHEN** any icon file `{variant}-{size}.png` exists in `public/icons/`
- **THEN** its pixel dimensions SHALL be `{size}×{size}`

### Requirement: Manifest declares default extension icons
The WXT manifest configuration SHALL declare default icons pointing to the active (teal) variant at all four sizes.

#### Scenario: Manifest icons field set in wxt.config.ts
- **WHEN** `wxt.config.ts` is processed during build
- **THEN** `manifest.icons` SHALL map sizes `16`, `32`, `48`, `128` to `/icons/active-16.png`, `/icons/active-32.png`, `/icons/active-48.png`, `/icons/active-128.png` respectively

#### Scenario: Default toolbar icon visible before any tab interaction
- **WHEN** the extension is loaded in Chrome and no tab has been activated yet
- **THEN** Chrome SHALL display the active (teal) icon from the manifest `icons` field in the toolbar

### Requirement: Icon toggle references valid asset paths
The icon-toggle module SHALL reference icon paths that correspond to files in `public/icons/`.

#### Scenario: Active icon path constants match assets
- **WHEN** `ACTIVE_ICON` is defined in `icon-toggle.ts`
- **THEN** it SHALL reference paths `/icons/active-16.png` and `/icons/active-32.png`
- **THEN** those paths SHALL resolve to existing files in `public/icons/`

#### Scenario: Inactive icon path constants match assets
- **WHEN** `INACTIVE_ICON` is defined in `icon-toggle.ts`
- **THEN** it SHALL reference paths `/icons/inactive-16.png` and `/icons/inactive-32.png`
- **THEN** those paths SHALL resolve to existing files in `public/icons/`

### Requirement: Notification icon references valid asset path
The background service worker SHALL use a notification icon path that resolves to an existing asset.

#### Scenario: Notification iconUrl points to active-48
- **WHEN** `chrome.notifications.create` is called in the background worker
- **THEN** the `iconUrl` field SHALL be `/icons/active-48.png`
- **THEN** that path SHALL resolve to an existing file in `public/icons/`
