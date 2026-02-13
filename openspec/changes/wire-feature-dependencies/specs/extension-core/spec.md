## MODIFIED Requirements

### Requirement: Breathing light effect on extension-opened tabs
Tabs opened by the extension (e.g., from temporal routines workspace preparation) SHALL display a configurable breathing light border effect to visually distinguish them from user-opened tabs. The background service worker's `applyBreathingLight` callback SHALL send a real message to the content script to enable the effect.

#### Scenario: Extension-opened tab shows breathing light
- **WHEN** the extension opens a new tab via workspace preparation
- **THEN** the background service worker SHALL send a `enableBreathingLight` message to the tab's content script via `chrome.tabs.sendMessage`
- **THEN** the content script SHALL instantiate the `BreathingLight` class with the configured color from storage

#### Scenario: Content script listens for breathing light activation
- **WHEN** the content script bootstraps on a page
- **THEN** it SHALL register a message listener for `enableBreathingLight` messages
- **THEN** upon receiving the message, it SHALL create and enable a `BreathingLight` instance on the document

#### Scenario: Breathing light color is configurable
- **WHEN** the user changes the breathing light color in settings
- **THEN** all extension-opened tabs SHALL update to use the new color

#### Scenario: Breathing light can be disabled
- **WHEN** the user disables the breathing light feature in settings
- **THEN** no extension-opened tabs SHALL display the border effect
