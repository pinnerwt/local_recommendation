## ADDED Requirements

### Requirement: CUSUM change-point detector
The system SHALL provide a generic CUSUM (Cumulative Sum) change-point detector that identifies sustained directional shifts in sequential numeric signals. The detector SHALL track two cumulative sums (`gPlus` for upward shifts, `gMinus` for downward shifts) and signal a change when either sum exceeds a configurable threshold.

#### Scenario: Create detector with configurable parameters
- **WHEN** `createCUSUMDetector({ threshold: 4.0, drift: 0.5 })` is called
- **THEN** the system SHALL return a `CUSUMDetector` instance with `gPlus = 0` and `gMinus = 0`
- **THEN** the detector SHALL use the provided `threshold` and `drift` values for all subsequent updates

#### Scenario: No detection on neutral input
- **WHEN** the detector receives 20 consecutive zero-value updates
- **THEN** `update(0)` SHALL return `false` for every call
- **THEN** `gPlus` and `gMinus` SHALL remain at 0

#### Scenario: No false detection on alternating noise
- **WHEN** the detector receives alternating +1/-1 signals for 20 iterations
- **THEN** `update()` SHALL return `false` for all iterations
- **THEN** the cumulative sums SHALL not exceed the threshold

#### Scenario: Detection on sustained positive burst
- **WHEN** the detector receives 10+ consecutive +1 signals
- **THEN** `update(1)` SHALL return `true` at the point where `gPlus` exceeds the threshold
- **THEN** detection SHALL occur within the burst (not after)

#### Scenario: Detection on sustained negative burst
- **WHEN** the detector receives 10+ consecutive -1 signals
- **THEN** `update(-1)` SHALL return `true` at the point where `gMinus` exceeds the threshold

#### Scenario: Auto-reset after detection
- **WHEN** a change is detected (update returns `true`)
- **THEN** both `gPlus` and `gMinus` SHALL be reset to 0
- **THEN** the next `update()` call SHALL start from a fresh state

### Requirement: CUSUM state serialization for persistence
The detector SHALL support serializing and restoring its internal state to enable persistence across Chrome MV3 service worker restarts. State operations SHALL be pure — no `chrome.storage` access within the detector.

#### Scenario: State serialization round-trip
- **WHEN** `getState()` is called on a detector with accumulated values
- **THEN** it SHALL return `{ gPlus: number, gMinus: number }`
- **WHEN** a new detector is created and `loadState(state)` is called with the serialized state
- **THEN** the detector SHALL resume from the exact same internal state
- **THEN** subsequent `update()` calls SHALL produce identical results as if no serialization occurred

#### Scenario: Reset clears state
- **WHEN** `reset()` is called on a detector with non-zero cumulative sums
- **THEN** `gPlus` and `gMinus` SHALL both become 0

### Requirement: CUSUM formula correctness
The detector SHALL implement the standard two-sided CUSUM algorithm: `gPlus = max(gPlus + value - drift, 0)` and `gMinus = max(gMinus - value - drift, 0)`. A change is detected when `gPlus > threshold` OR `gMinus > threshold`.

#### Scenario: Configurable threshold sensitivity
- **WHEN** a detector is created with `threshold: 2.0` (low sensitivity)
- **THEN** it SHALL detect shifts after fewer sustained signals than a detector with `threshold: 8.0`
- **WHEN** a detector is created with `threshold: 8.0` (high sensitivity)
- **THEN** it SHALL require more sustained signals before triggering
