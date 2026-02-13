import type { TemporalPattern } from '../../infra/recommendation/temporal-patterns.ts';

export interface WorkspacePreparerDeps {
  openTab: (url: string) => Promise<void>;
  getUrlsForTopics: (topics: string[]) => Promise<string[]>;
  applyBreathingLight: (tabUrl: string) => Promise<void>;
  isDomainMuted: (domain: string) => Promise<boolean>;
  getNow: () => number;
}

export interface PrepareOptions {
  leadTimeMinutes?: number;
  minConfidence?: number;
}

const DEFAULT_LEAD_TIME_MINUTES = 5;
const DEFAULT_MIN_CONFIDENCE = 0.8;

function parseSlotStartMinutes(timeSlot: string): number | null {
  const [start] = timeSlot.split('-');
  if (!start) {
    return null;
  }

  const [hourText, minuteText] = start.split(':');
  const hours = Number.parseInt(hourText ?? '', 10);
  const minutes = Number.parseInt(minuteText ?? '', 10);

  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }

  return hours * 60 + minutes;
}

function nowMinutesOfDay(now: number): number {
  const date = new Date(now);
  return date.getHours() * 60 + date.getMinutes();
}

export class WorkspacePreparer {
  constructor(private readonly deps: WorkspacePreparerDeps) {}

  async prepareForRoutine(
    pattern: TemporalPattern,
    domain: string,
    options: PrepareOptions = {},
  ): Promise<void> {
    const minConfidence = options.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
    if (pattern.confidence <= minConfidence) {
      return;
    }

    const isMuted = await this.deps.isDomainMuted(domain);
    if (isMuted) {
      return;
    }

    const slotStartMinutes = parseSlotStartMinutes(pattern.timeSlot);
    if (slotStartMinutes === null) {
      return;
    }

    const leadTimeMinutes = options.leadTimeMinutes ?? DEFAULT_LEAD_TIME_MINUTES;
    const nowMinutes = nowMinutesOfDay(this.deps.getNow());
    const withinLeadTimeWindow =
      nowMinutes >= slotStartMinutes - leadTimeMinutes && nowMinutes < slotStartMinutes;

    if (!withinLeadTimeWindow) {
      return;
    }

    const urls = await this.deps.getUrlsForTopics(pattern.topics);
    for (const url of urls) {
      await this.deps.openTab(url);
      await this.deps.applyBreathingLight(url);
    }
  }
}
