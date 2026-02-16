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

export function getBadgeTooltip(score: number, reason: string): string {
  if (score >= 0.5) {
    return `High relevance - ${reason}`;
  }
  return `Moderate relevance - ${reason}`;
}
