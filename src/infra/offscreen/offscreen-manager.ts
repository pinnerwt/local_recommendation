export interface OffscreenManagerDeps {
  createDocument: (options: {
    url: string;
    reasons: string[];
    justification: string;
  }) => Promise<void>;
  closeDocument: () => Promise<void>;
  hasDocument: () => Promise<boolean>;
}

const OFFSCREEN_OPTIONS = {
  url: '/entrypoints/offscreen.html',
  reasons: ['WORKERS'],
  justification: 'Run background LLM and recommendation jobs',
};

export class OffscreenManager {
  private active = false;

  constructor(private deps: OffscreenManagerDeps) {}

  async ensureCreated(): Promise<void> {
    const exists = await this.deps.hasDocument();
    if (exists) {
      this.active = true;
      return;
    }

    await this.deps.createDocument(OFFSCREEN_OPTIONS);
    this.active = true;
  }

  async destroy(): Promise<void> {
    if (!this.active) {
      return;
    }

    await this.deps.closeDocument();
    this.active = false;
  }

  isActive(): boolean {
    return this.active;
  }
}
