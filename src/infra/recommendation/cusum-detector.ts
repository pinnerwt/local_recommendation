export interface CUSUMDetector {
  update(value: number): boolean;
  getState(): { gPlus: number; gMinus: number };
  loadState(state: { gPlus: number; gMinus: number }): void;
  reset(): void;
}

export function createCUSUMDetector(opts: { threshold: number; drift: number }): CUSUMDetector {
  let gPlus = 0;
  let gMinus = 0;

  function update(value: number): boolean {
    gPlus = Math.max(gPlus + value - opts.drift, 0);
    gMinus = Math.max(gMinus - value - opts.drift, 0);

    if (gPlus > opts.threshold || gMinus > opts.threshold) {
      gPlus = 0;
      gMinus = 0;
      return true;
    }
    return false;
  }

  function getState() {
    return { gPlus, gMinus };
  }

  function loadState(state: { gPlus: number; gMinus: number }) {
    gPlus = state.gPlus;
    gMinus = state.gMinus;
  }

  function reset() {
    gPlus = 0;
    gMinus = 0;
  }

  return { update, getState, loadState, reset };
}
