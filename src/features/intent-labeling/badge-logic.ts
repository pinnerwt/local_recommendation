export type BadgeColor = 'green' | 'yellow';

export function getBadgeColor(score: number | null): BadgeColor | null {
  if (score === null) {
    return null;
  }

  if (score >= 0.5) {
    return 'green';
  }

  if (score >= 0.2) {
    return 'yellow';
  }

  return null;
}

export function getBadgeTooltip(score: number): string {
  if (score >= 0.5) {
    return `High relevance (${Math.round(score * 100)}%)`;
  }
  return `Moderate relevance (${Math.round(score * 100)}%)`;
}
