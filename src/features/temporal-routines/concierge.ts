export interface ConciergeDeps {
  sendNotification: (
    title: string,
    message: string,
    clickAction?: string,
  ) => Promise<void>;
  isRoutineNotificationEnabled: (routineId: string) => Promise<boolean>;
}

const CONTEXT_SWITCH_THRESHOLD_MINUTES = 15;

export class DigitalConcierge {
  constructor(private readonly deps: ConciergeDeps) {}

  async morningBriefing(routineId: string): Promise<void> {
    const enabled = await this.deps.isRoutineNotificationEnabled(routineId);
    if (!enabled) {
      return;
    }

    await this.deps.sendNotification(
      'Morning Briefing',
      'Your routine is starting now. Ready to begin?',
      `open-routine:${routineId}`,
    );
  }

  async contextSwitchSuggestion(
    routineId: string,
    distractionMinutes: number,
  ): Promise<void> {
    if (distractionMinutes < CONTEXT_SWITCH_THRESHOLD_MINUTES) {
      return;
    }

    const enabled = await this.deps.isRoutineNotificationEnabled(routineId);
    if (!enabled) {
      return;
    }

    await this.deps.sendNotification(
      'Context Switch Suggestion',
      `You have spent ${distractionMinutes} minutes on a distraction domain. Switch back to your routine?`,
      `open-routine:${routineId}`,
    );
  }
}
