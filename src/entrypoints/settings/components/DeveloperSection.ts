export interface DeveloperDeps {
  getDebugMode: () => Promise<boolean>;
  setDebugMode: (enabled: boolean) => Promise<void>;
  openDebugPanel: () => Promise<void>;
}

export function createDeveloperSection(deps: DeveloperDeps) {
  let debugEnabled = false;

  return {
    getDebugMode(): boolean {
      return debugEnabled;
    },

    async load(): Promise<boolean> {
      debugEnabled = await deps.getDebugMode();
      return debugEnabled;
    },

    async toggle(enabled: boolean): Promise<void> {
      debugEnabled = enabled;
      await deps.setDebugMode(enabled);
    },

    async openDebugPanel(): Promise<void> {
      await deps.openDebugPanel();
    },
  };
}
