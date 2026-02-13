import type { UserSignal } from '../messaging/contracts.ts';

export interface SignalReporter {
  report(signal: UserSignal): Promise<void>;
}

interface PageInfo {
  url: string;
  domain: string;
}

const BOUNCE_THRESHOLD_MS = 5_000;

export class SignalCollector {
  private dwellStart = 0;
  private clickCount = 0;

  constructor(
    private readonly reporter: SignalReporter,
    private readonly page: PageInfo,
  ) {}

  startDwellTracking(startTime: number): void {
    this.dwellStart = startTime;
  }

  stopDwellTracking(endTime: number): void {
    const dwellMs = endTime - this.dwellStart;

    void this.reporter.report(this.createSignal('dwell', dwellMs));

    if (dwellMs < BOUNCE_THRESHOLD_MS) {
      void this.reporter.report(this.createSignal('bounce', 1));
    }
  }

  reportScrollDepth(percentage: number): void {
    void this.reporter.report(this.createSignal('scroll', percentage));
  }

  reportClick(): void {
    this.clickCount++;
    void this.reporter.report(this.createSignal('click', this.clickCount));
  }

  reportReturnVisit(visitCount: number): void {
    void this.reporter.report(this.createSignal('return-visit', visitCount));
  }

  private createSignal(type: UserSignal['type'], value: number): UserSignal {
    return {
      type,
      url: this.page.url,
      domain: this.page.domain,
      value,
      timestamp: Date.now(),
    };
  }
}
