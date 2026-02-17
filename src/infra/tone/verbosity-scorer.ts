/**
 * Coleman-Liau Index: CLI = 0.0588L − 0.296S − 15.8
 * L = average letters per 100 words
 * S = average sentences per 100 words
 * Normalized: clamp(CLI / 16, 0, 1)
 */
export function computeColemanLiau(text: string): number {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return 0;

  const letters = text.replace(/[^a-zA-Z]/g, '').length;
  const sentences = (text.match(/[.!?]+/g) ?? []).length || 1;

  const L = (letters / words.length) * 100;
  const S = (sentences / words.length) * 100;
  const CLI = 0.0588 * L - 0.296 * S - 15.8;

  return Math.max(0, Math.min(1, CLI / 16));
}

/**
 * Type-Token Ratio: uniqueWords / totalWords
 */
export function computeTypeTokenRatio(text: string): number {
  const words = text
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return 0;
  const unique = new Set(words);
  return unique.size / words.length;
}

/**
 * Verbosity composite: 0.7 × CLI + 0.3 × (1 − TTR)
 * Empty/single-word → 0.0
 */
export function computeVerbosity(text: string): number {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length <= 1) return 0;

  const cli = computeColemanLiau(text);
  const ttr = computeTypeTokenRatio(text);
  return 0.7 * cli + 0.3 * (1 - ttr);
}
