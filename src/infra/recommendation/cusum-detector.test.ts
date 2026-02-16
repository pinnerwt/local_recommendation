import { describe, it, expect, beforeEach } from 'bun:test';
import { createCUSUMDetector } from './cusum-detector';

describe('CUSUMDetector', () => {
  let detector: ReturnType<typeof createCUSUMDetector>;

  beforeEach(() => {
    detector = createCUSUMDetector({ threshold: 4.0, drift: 0.5 });
  });

  it('no detection on neutral input (20 zeros)', () => {
    for (let i = 0; i < 20; i++) {
      const detected = detector.update(0);
      expect(detected).toBe(false);
    }
  });

  it('no detection on alternating noise (+1, -1)', () => {
    for (let i = 0; i < 20; i++) {
      const value = i % 2 === 0 ? 1 : -1;
      const detected = detector.update(value);
      expect(detected).toBe(false);
    }
  });

  it('detection on sustained positive burst (10+ consecutive +1)', () => {
    let detectionFound = false;
    for (let i = 0; i < 15; i++) {
      const detected = detector.update(1);
      if (detected) {
        detectionFound = true;
        break;
      }
    }
    expect(detectionFound).toBe(true);
  });

  it('detection on sustained negative burst (10+ consecutive -1)', () => {
    let detectionFound = false;
    for (let i = 0; i < 15; i++) {
      const detected = detector.update(-1);
      if (detected) {
        detectionFound = true;
        break;
      }
    }
    expect(detectionFound).toBe(true);
  });

  it('auto-reset after detection (gPlus and gMinus reset to 0)', () => {
    // Trigger detection with positive burst
    for (let i = 0; i < 15; i++) {
      const detected = detector.update(1);
      if (detected) {
        break;
      }
    }

    // After detection, state should be reset
    const state = detector.getState();
    expect(state.gPlus).toBe(0);
    expect(state.gMinus).toBe(0);

    // Next update should start fresh
    const nextDetected = detector.update(0);
    expect(nextDetected).toBe(false);
  });

  it('state serialization and deserialization (round-trip)', () => {
    // Feed some values to build up state
    detector.update(1);
    detector.update(1);
    detector.update(1);

    const savedState = detector.getState();
    expect(savedState.gPlus).toBeGreaterThan(0);

    // Create new detector and load state
    const detector2 = createCUSUMDetector({ threshold: 4.0, drift: 0.5 });
    detector2.loadState(savedState);

    const restoredState = detector2.getState();
    expect(restoredState.gPlus).toBe(savedState.gPlus);
    expect(restoredState.gMinus).toBe(savedState.gMinus);
  });

  it('configurable threshold sensitivity (lower threshold detects faster)', () => {
    const sensitiveDetector = createCUSUMDetector({ threshold: 1.0, drift: 0.5 });
    const insensitiveDetector = createCUSUMDetector({ threshold: 5.0, drift: 0.5 });

    let sensitiveDetectionStep = -1;
    let insensitiveDetectionStep = -1;

    // Feed same sequence to both
    for (let i = 0; i < 30; i++) {
      if (sensitiveDetectionStep === -1 && sensitiveDetector.update(1)) {
        sensitiveDetectionStep = i;
      }
      if (insensitiveDetectionStep === -1 && insensitiveDetector.update(1)) {
        insensitiveDetectionStep = i;
      }
    }

    // Sensitive detector should detect earlier (lower step number)
    expect(sensitiveDetectionStep).toBeGreaterThanOrEqual(0);
    expect(insensitiveDetectionStep).toBeGreaterThanOrEqual(0);
    expect(sensitiveDetectionStep).toBeLessThan(insensitiveDetectionStep);
  });
});
