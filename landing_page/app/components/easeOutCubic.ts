export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
