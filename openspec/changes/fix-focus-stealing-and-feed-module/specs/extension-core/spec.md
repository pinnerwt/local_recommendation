## ADDED Requirements

### Requirement: No-focus-stealing constraint for all extension actions
The extension SHALL NEVER steal focus from the user's current page. All tabs created by the extension SHALL use `active: false`. All navigations triggered by extension features SHALL open a new background tab via the `openBackgroundTab` RPC message rather than replacing the current page with `window.location` assignment.

#### Scenario: Extension-created tabs do not steal focus
- **WHEN** any extension feature creates a new tab (e.g., workspace preparation, prediction navigation, feed card click)
- **THEN** the tab SHALL be created with `active: false` so the user's current tab retains focus

#### Scenario: Extension features never navigate the current tab away
- **WHEN** any extension feature triggers navigation to a URL (e.g., clicking "Up Next" bubble, clicking a feed card)
- **THEN** the feature SHALL NOT use `window.location.assign`, `window.location.href` assignment, or `window.location.replace`
- **THEN** the feature SHALL instead call `sendMessage('openBackgroundTab', { url })` to open the URL in a new background tab

### Requirement: Background tab RPC message
The messaging protocol SHALL include an `openBackgroundTab` message that allows any entrypoint (content script, popup, side panel, new tab page) to request that the background service worker opens a URL in a new non-focused tab.

#### Scenario: Content script requests a background tab
- **WHEN** a content script calls `sendMessage('openBackgroundTab', { url })`
- **THEN** the background handler SHALL call `chrome.tabs.create({ url, active: false })`
- **THEN** the content script's current page SHALL remain focused and unaffected

#### Scenario: New Tab page requests a background tab
- **WHEN** the New Tab entrypoint calls `sendMessage('openBackgroundTab', { url })`
- **THEN** the background handler SHALL open the URL in a new tab with `active: false`
- **THEN** the New Tab page SHALL remain visible and focused

#### Scenario: Invalid URL is handled gracefully
- **WHEN** `openBackgroundTab` is called with an empty or malformed URL
- **THEN** the handler SHALL not create a tab
- **THEN** no error SHALL propagate to the calling entrypoint
