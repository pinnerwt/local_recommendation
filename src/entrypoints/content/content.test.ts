import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import type { SignalReporter } from '../../infra/recommendation/signal-collector.ts';
import { FeatureRegistry } from '../../infra/ui/feature-registry.ts';
import { SignalCollector } from '../../infra/recommendation/signal-collector.ts';

const sendMessageMock = mock(async () => ({
  llm: { url: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4o' },
  breathingLightColor: '#4A90D9',
  breathingLightEnabled: true,
}));
const enableBreathingLightMock = mock(() => {});
const breathingLightCtorMock = mock((_color: string) => {});

mock.module('../../infra/messaging/rpc.ts', () => ({
  sendMessage: sendMessageMock,
}));

mock.module('../../infra/ui/breathing-light.ts', () => ({
  BreathingLight: class {
    constructor(_doc: Document, options: { color: string }) {
      breathingLightCtorMock(options.color);
    }

    enable() {
      enableBreathingLightMock();
    }
  },
}));

type BootstrapDeps = {
  isDomainWhitelisted: (domain: string) => Promise<boolean>;
  isDomainMuted: (domain: string) => Promise<boolean>;
  getFeatureToggles: () => Promise<Record<string, boolean>>;
  mountShadowRoot: (doc: Document) => { container: HTMLElement };
  createRegistry: () => FeatureRegistry;
  createSignalCollector: (
    reporter: SignalReporter,
    page: { url: string; domain: string },
  ) => SignalCollector;
  getSignalReporter: () => SignalReporter;
  getCurrentUrl: () => string;
};

const defineContentScriptMock = <T>(config: T): T => config;

(globalThis as Record<string, unknown>).defineContentScript = defineContentScriptMock;

let bootstrapContentScript: (deps: BootstrapDeps) => Promise<{
  activated: boolean;
  registry?: FeatureRegistry;
  collector?: SignalCollector;
}>;
let registerBreathingLightListener: (() => void) | undefined;

const loadModule = async () => {
  if (!bootstrapContentScript) {
    const mod = await import('./index.tsx');
    bootstrapContentScript = mod.bootstrapContentScript;
    registerBreathingLightListener = (mod as Record<string, unknown>).registerBreathingLightListener as
      | (() => void)
      | undefined;
  }
};

describe('content bootstrap', () => {
  beforeEach(async () => {
    await loadModule();
    sendMessageMock.mockReset();
    sendMessageMock.mockResolvedValue({
      llm: { url: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4o' },
      breathingLightColor: '#4A90D9',
      breathingLightEnabled: true,
    });
    enableBreathingLightMock.mockReset();
    breathingLightCtorMock.mockReset();
    Object.defineProperty(globalThis, 'document', {
      value: {} as Document,
      configurable: true,
      writable: true,
    });
  });

  const createDeps = (overrides: Partial<BootstrapDeps> = {}) => {
    const toggles = {
      'predictive-preload': true,
      'web-summaries': false,
    };
    const container = {} as HTMLElement;

    const isDomainWhitelisted = mock(async () => true);
    const isDomainMuted = mock(async () => false);
    const getFeatureToggles = mock(async () => toggles);
    const mountShadowRoot = mock(() => ({ container }));

    const registry = new FeatureRegistry();
    const activateAll = mock(() => {});
    registry.activateAll = activateAll;
    const createRegistry = mock(() => registry);

    const reporter: SignalReporter = {
      report: mock(async () => {}),
    };
    const getSignalReporter = mock(() => reporter);

    const collector = new SignalCollector(reporter, {
      url: 'https://example.com/path',
      domain: 'example.com',
    });
    const startDwellTracking = mock(() => {});
    collector.startDwellTracking = startDwellTracking;
    const createSignalCollector = mock(() => collector);

    const getCurrentUrl = mock(() => 'https://example.com/path');

    const deps: BootstrapDeps = {
      isDomainWhitelisted,
      isDomainMuted,
      getFeatureToggles,
      mountShadowRoot,
      createRegistry,
      createSignalCollector,
      getSignalReporter,
      getCurrentUrl,
      ...overrides,
    };

    return {
      deps,
      mocks: {
        toggles,
        container,
        isDomainWhitelisted,
        isDomainMuted,
        getFeatureToggles,
        mountShadowRoot,
        createRegistry,
        activateAll,
        getSignalReporter,
        createSignalCollector,
        startDwellTracking,
        getCurrentUrl,
        registry,
        collector,
      },
    };
  };

  it('skips all activation on non-whitelisted domain', async () => {
    const { deps, mocks } = createDeps({
      isDomainWhitelisted: mock(async () => false),
    });

    const result = await bootstrapContentScript(deps);

    expect(result).toEqual({ activated: false });
    expect(mocks.isDomainMuted).not.toHaveBeenCalled();
    expect(mocks.mountShadowRoot).not.toHaveBeenCalled();
    expect(mocks.createRegistry).not.toHaveBeenCalled();
    expect(mocks.createSignalCollector).not.toHaveBeenCalled();
  });

  it('skips activation on muted domain even if whitelisted', async () => {
    const { deps, mocks } = createDeps({
      isDomainMuted: mock(async () => true),
    });

    const result = await bootstrapContentScript(deps);

    expect(result).toEqual({ activated: false });
    expect(mocks.mountShadowRoot).not.toHaveBeenCalled();
    expect(mocks.createRegistry).not.toHaveBeenCalled();
    expect(mocks.createSignalCollector).not.toHaveBeenCalled();
  });

  it('mounts shadow root on whitelisted domain', async () => {
    const { deps, mocks } = createDeps();

    await bootstrapContentScript(deps);

    expect(mocks.mountShadowRoot).toHaveBeenCalledTimes(1);
    expect(mocks.mountShadowRoot).toHaveBeenCalledWith(document);
  });

  it('activates feature registry with correct page context on whitelisted domain', async () => {
    const { deps, mocks } = createDeps();

    const result = await bootstrapContentScript(deps);

    expect(result.activated).toBe(true);
    expect(result.registry).toBe(mocks.registry);
    expect(mocks.activateAll).toHaveBeenCalledTimes(1);
    expect(mocks.activateAll).toHaveBeenCalledWith(
      mocks.container,
      { url: 'https://example.com/path', domain: 'example.com' },
      mocks.toggles,
    );
  });

  it('starts signal collector on whitelisted domain', async () => {
    const { deps, mocks } = createDeps();

    const result = await bootstrapContentScript(deps);

    expect(result.collector).toBe(mocks.collector);
    expect(mocks.createSignalCollector).toHaveBeenCalledTimes(1);
    expect(mocks.createSignalCollector).toHaveBeenCalledWith(
      expect.objectContaining({ report: expect.any(Function) }),
      { url: 'https://example.com/path', domain: 'example.com' },
    );
    expect(mocks.startDwellTracking).toHaveBeenCalledTimes(1);
    expect(mocks.startDwellTracking).toHaveBeenCalledWith(expect.any(Number));
  });

  it('passes feature toggles to registry activation', async () => {
    const { deps, mocks } = createDeps();

    await bootstrapContentScript(deps);

    expect(mocks.getFeatureToggles).toHaveBeenCalledTimes(1);
    expect(mocks.activateAll).toHaveBeenCalledWith(
      mocks.container,
      { url: 'https://example.com/path', domain: 'example.com' },
      mocks.toggles,
    );
  });

  it('enables breathing light when enableBreathingLight message is received', async () => {
    let messageHandler:
      | ((
          message: unknown,
          sender: chrome.runtime.MessageSender,
          sendResponse: (response?: unknown) => void,
        ) => unknown)
      | undefined;
    const addListener = mock(
      (
        handler: (
          message: unknown,
          sender: chrome.runtime.MessageSender,
          sendResponse: (response?: unknown) => void,
        ) => unknown,
      ) => {
        messageHandler = handler;
      },
    );
    (globalThis as Record<string, unknown>).chrome = {
      ...(globalThis as Record<string, unknown>).chrome as object,
      runtime: {
        ...chrome.runtime,
        onMessage: {
          addListener,
          removeListener: () => {},
          hasListener: () => false,
        },
      },
    };

    expect(registerBreathingLightListener).toBeDefined();
    registerBreathingLightListener?.();
    expect(addListener).toHaveBeenCalledTimes(1);

    messageHandler?.({ type: 'enableBreathingLight' }, {} as chrome.runtime.MessageSender, () => {});

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sendMessageMock).toHaveBeenCalledWith('getSettings');
    expect(breathingLightCtorMock).toHaveBeenCalledWith('#4A90D9');
    expect(enableBreathingLightMock).toHaveBeenCalledTimes(1);
  });
});
