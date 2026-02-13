export interface LlmConfigState {
  url: string;
  apiKey: string;
  model: string;
  testStatus: 'idle' | 'testing' | 'success' | 'error';
  errorMessage: string | null;
  apiKeyRevealed: boolean;
}

export interface LlmConfigDeps {
  loadConfig: () => Promise<{ url: string; apiKey: string; model: string }>;
  saveConfig: (config: { url: string; apiKey: string; model: string }) => Promise<void>;
  testConnection: (config: { url: string; apiKey: string; model: string }) => Promise<boolean>;
}

const INITIAL_STATE: LlmConfigState = {
  url: '',
  apiKey: '',
  model: '',
  testStatus: 'idle',
  errorMessage: null,
  apiKeyRevealed: false,
};

export function maskApiKey(key: string): string {
  if (key.length === 0) {
    return '';
  }

  if (key.length < 10) {
    return '***';
  }

  return `${key.slice(0, 3)}...${key.slice(-6)}`;
}

export function createLlmConfigSection(deps: LlmConfigDeps) {
  let state: LlmConfigState = { ...INITIAL_STATE };

  const getConfig = () => ({
    url: state.url,
    apiKey: state.apiKey,
    model: state.model,
  });

  return {
    getState(): LlmConfigState {
      return { ...state };
    },

    update(next: Partial<Pick<LlmConfigState, 'url' | 'apiKey' | 'model'>>): void {
      state = { ...state, ...next };
    },

    toggleApiKeyRevealed(): boolean {
      state = { ...state, apiKeyRevealed: !state.apiKeyRevealed };
      return state.apiKeyRevealed;
    },

    async load(): Promise<LlmConfigState> {
      const config = await deps.loadConfig();
      state = {
        ...state,
        url: config.url,
        apiKey: config.apiKey,
        model: config.model,
      };
      return { ...state };
    },

    async save(): Promise<void> {
      await deps.saveConfig(getConfig());
    },

    async test(): Promise<boolean> {
      state = { ...state, testStatus: 'testing', errorMessage: null };

      try {
        const ok = await deps.testConnection(getConfig());
        state = {
          ...state,
          testStatus: ok ? 'success' : 'error',
          errorMessage: ok ? null : 'Connection test failed',
        };
        return ok;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Connection test failed';
        state = { ...state, testStatus: 'error', errorMessage: message };
        return false;
      }
    },
  };
}
