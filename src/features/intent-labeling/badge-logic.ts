export type BadgeColor = 'green' | 'yellow' | 'red' | 'grey';

export function getBadgeColor(score: number | null): BadgeColor {
  if (score === null) {
    return 'grey';
  }

  if (score >= 0.7) {
    return 'green';
  }

  if (score >= 0.4) {
    return 'yellow';
  }

  return 'red';
}

export function getBadgeTooltip(score: number, reason: string): string {
  const percent = Math.round(score * 100);
  return `Relevance: ${percent}% - ${reason}`;
}
