export interface ServiceAdapter {
  id: string;
  name: string;
  requiredConfig: string[];
  execute(action: string, params: Record<string, unknown>): Promise<unknown>;
}

export interface AdapterRegistryDeps {
  getConfig: (serviceId: string) => Promise<Record<string, string> | undefined>;
}

export class AdapterRegistry {
  private readonly adapters = new Map<string, ServiceAdapter>();

  constructor(private readonly deps: AdapterRegistryDeps) {}

  register(adapter: ServiceAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  get(id: string): ServiceAdapter | undefined {
    return this.adapters.get(id);
  }

  list(): ServiceAdapter[] {
    return [...this.adapters.values()];
  }

  async isConfigured(id: string): Promise<boolean> {
    const adapter = this.get(id);
    if (!adapter) {
      return false;
    }

    const config = await this.deps.getConfig(id);
    if (!config) {
      return false;
    }

    return adapter.requiredConfig.every((key) => {
      const value = config[key];
      return typeof value === 'string' && value.length > 0;
    });
  }
}
