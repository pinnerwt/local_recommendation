/// <reference types="chrome-types" />

export interface OffscreenManager {
  ensure(): Promise<void>;
  close(): Promise<void>;
}

type AlarmInfo = { periodInMinutes?: number; delayInMinutes?: number };
type AlarmHandler = () => Promise<void>;

const ALARM_PREFIX = 'job:';

export class JobScheduler {
  private handlers = new Map<string, AlarmHandler>();

  constructor(private offscreen: OffscreenManager) {
    chrome.alarms.onAlarm.addListener((alarm: { name: string }) => {
      void this.handleAlarm(alarm);
    });
  }

  async schedule(name: string, info: AlarmInfo): Promise<void> {
    chrome.alarms.create(`${ALARM_PREFIX}${name}`, info);
  }

  async cancel(name: string): Promise<void> {
    await chrome.alarms.clear(`${ALARM_PREFIX}${name}`);
  }

  on(name: string, handler: AlarmHandler): void {
    this.handlers.set(name, handler);
  }

  async getScheduled(): Promise<Array<{ name: string; periodInMinutes?: number }>> {
    return chrome.alarms.getAll();
  }

  private async handleAlarm(alarm: { name: string }): Promise<void> {
    if (!alarm.name.startsWith(ALARM_PREFIX)) return;

    const jobName = alarm.name.slice(ALARM_PREFIX.length);
    const handler = this.handlers.get(jobName);
    if (!handler) return;

    await this.offscreen.ensure();
    await handler();
  }
}
