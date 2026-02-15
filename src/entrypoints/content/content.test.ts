import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import type { ExtractionPlan, FeatureToggles } from '../../infra/messaging/contracts.ts';
import type { SignalReporter } from '../../infra/recommendation/signal-collector.ts';
import { FeatureRegistry } from '../../infra/ui/feature-registry.ts';
import { SignalCollector } from '../../infra/recommendation/signal-collector.ts';
import { mergeTogglesWithEntitlements } from '../../infra/subscription/license.ts';
import type { SubscriptionStatus } from '../../infra/subscription/types.ts';

const sendMessageMock = mock<(...args: unknown[]) => Promise<unknown>>(async () => ({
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

mock.module('../../infra/logging/logger.ts', () => ({
  createLogger: () => ({
    debug: mock(() => {}),
    info: mock(() => {}),
    warn: mock(() => {}),
    error: mock(() => {}),
  }),
}));

const measureAsyncCalls: Array<{ op: string; meta?: unknown }> = [];
mock.module('../../infra/performance/measure.ts', () => ({
  measureAsync: async (op: string, fn: () => Promise<unknown>, meta?: unknown) => {
    measureAsyncCalls.push({ op, meta });
    return fn();
  },
  _getBuffer: () => [],
  _clearBuffer: () => {},
  _flushBuffer: async () => {},
}));

const activateOverlaysMock = mock(() => {});
const deactivateOverlaysMock = mock(() => {});
const isVisualizerActiveMock = mock(() => false);

mock.module('../../features/extraction-plan-visualizer/index.ts', () => ({
  activateOverlays: activateOverlaysMock,
  deactivateOverlays: deactivateOverlaysMock,
  isVisualizerActive: isVisualizerActiveMock,
  default: {
    id: 'extraction-plan-visualizer',
    shouldActivate: () => false,
    mount: () => {},
    unmount: () => {},
  },
}));

type BootstrapDeps = {
  isDomainWhitelisted: (domain: string) => Promise<boolean>;
  isDomainMuted: (domain: string) => Promise<boolean>;
  getFeatureToggles: () => Promise<FeatureToggles>;
  getSubscriptionStatus: () => Promise<SubscriptionStatus>;
  getExtractionPlan: (domain: string) => Promise<ExtractionPlan | null>;
  generateExtractionPlan: (domain: string, html: string) => Promise<void>;
  mountShadowRoot: (doc: Document) => { container: HTMLElement };
  createRegistry: () => FeatureRegistry;
  createSignalCollector: (
    reporter: SignalReporter,
    page: { url: string; domain: string },
  ) => SignalCollector;
  getSignalReporter: () => SignalReporter;
  getCurrentUrl: () => string;
  getDocumentHtml: () => string;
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
    const toggles: FeatureToggles = {
      'predictive-preload': true,
      'web-summaries': false,
      'auto-interactions': true,
      'content-filter': true,
      'discovery-feed': true,
      'temporal-routines': true,
      'intent-labeling': true,
      'browser-agent': true,
    };
    const container = {} as HTMLElement;
    const subscriptionStatus: SubscriptionStatus = {
      tier: 'free',
      trial: false,
      expiresAt: '1970-01-01T00:00:00.000Z',
      featuresEnabled: [],
      lastValidated: 0,
      cachedAt: 0,
    };

    const isDomainWhitelisted = mock(async () => true);
    const isDomainMuted = mock(async () => false);
    const getFeatureToggles = mock(async () => toggles);
    const getSubscriptionStatus = mock(async () => subscriptionStatus);
    const getExtractionPlan = mock(async (_domain: string): Promise<ExtractionPlan | null> => null);
    const generateExtractionPlan = mock(async (_domain: string, _html: string): Promise<void> => {});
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
    const getDocumentHtml = mock(() => '<html><body>test</body></html>');

    const deps: BootstrapDeps = {
      isDomainWhitelisted,
      isDomainMuted,
      getFeatureToggles,
      getSubscriptionStatus,
      getExtractionPlan,
      generateExtractionPlan,
      mountShadowRoot,
      createRegistry,
      createSignalCollector,
      getSignalReporter,
      getCurrentUrl,
      getDocumentHtml,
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
        getSubscriptionStatus,
        getExtractionPlan,
        generateExtractionPlan,
        mountShadowRoot,
        createRegistry,
        activateAll,
        getSignalReporter,
        createSignalCollector,
        startDwellTracking,
        getCurrentUrl,
        getDocumentHtml,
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
    const expectedMergedToggles = mergeTogglesWithEntitlements(mocks.toggles, {
      tier: 'free',
      trial: false,
      expiresAt: '1970-01-01T00:00:00.000Z',
      featuresEnabled: [],
      lastValidated: 0,
      cachedAt: 0,
    });

    expect(result.activated).toBe(true);
    expect(result.registry).toBe(mocks.registry);
    expect(mocks.activateAll).toHaveBeenCalledTimes(1);
    expect(mocks.activateAll).toHaveBeenCalledWith(
      mocks.container,
      { url: 'https://example.com/path', domain: 'example.com' },
      expectedMergedToggles,
      undefined,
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
    expect(mocks.getSubscriptionStatus).toHaveBeenCalledTimes(1);
    expect(mocks.activateAll).toHaveBeenCalledWith(
      mocks.container,
      { url: 'https://example.com/path', domain: 'example.com' },
      mergeTogglesWithEntitlements(mocks.toggles, {
        tier: 'free',
        trial: false,
        expiresAt: '1970-01-01T00:00:00.000Z',
        featuresEnabled: [],
        lastValidated: 0,
        cachedAt: 0,
      }),
      undefined,
    );
  });

  describe('subscription-aware feature activation', () => {
    const allEnabledToggles: FeatureToggles = {
      'predictive-preload': true,
      'web-summaries': true,
      'auto-interactions': true,
      'content-filter': true,
      'discovery-feed': true,
      'temporal-routines': true,
      'intent-labeling': true,
      'browser-agent': true,
    };

    const createSubscriptionStatus = (
      tier: SubscriptionStatus['tier'],
      trial: boolean,
    ): SubscriptionStatus => ({
      tier,
      trial,
      expiresAt: '2099-01-01T00:00:00.000Z',
      featuresEnabled: [],
      lastValidated: 1,
      cachedAt: 1,
    });

    it('forces premium features off for free tier when all toggles are on', async () => {
      const status = createSubscriptionStatus('free', false);
      const { deps, mocks } = createDeps({
        getFeatureToggles: mock(async () => allEnabledToggles),
        getSubscriptionStatus: mock(async () => status),
      });

      await bootstrapContentScript(deps);

      const expected = mergeTogglesWithEntitlements(allEnabledToggles, status);
      expect(Object.values(expected).filter(Boolean)).toHaveLength(4);
      expect(mocks.activateAll).toHaveBeenCalledWith(
        mocks.container,
        { url: 'https://example.com/path', domain: 'example.com' },
        expected,
        undefined,
      );
    });

    it('keeps all eight features on for premium tier when all toggles are on', async () => {
      const status = createSubscriptionStatus('premium', false);
      const { deps, mocks } = createDeps({
        getFeatureToggles: mock(async () => allEnabledToggles),
        getSubscriptionStatus: mock(async () => status),
      });

      await bootstrapContentScript(deps);

      const expected = mergeTogglesWithEntitlements(allEnabledToggles, status);
      expect(Object.values(expected).filter(Boolean)).toHaveLength(8);
      expect(mocks.activateAll).toHaveBeenCalledWith(
        mocks.container,
        { url: 'https://example.com/path', domain: 'example.com' },
        expected,
        undefined,
      );
    });

    it('keeps all eight features on for trial tier when all toggles are on', async () => {
      const status = createSubscriptionStatus('trial', true);
      const { deps, mocks } = createDeps({
        getFeatureToggles: mock(async () => allEnabledToggles),
        getSubscriptionStatus: mock(async () => status),
      });

      await bootstrapContentScript(deps);

      const expected = mergeTogglesWithEntitlements(allEnabledToggles, status);
      expect(Object.values(expected).filter(Boolean)).toHaveLength(8);
      expect(mocks.activateAll).toHaveBeenCalledWith(
        mocks.container,
        { url: 'https://example.com/path', domain: 'example.com' },
        expected,
        undefined,
      );
    });

    it('preserves user-disabled free feature for premium tier', async () => {
      const status = createSubscriptionStatus('premium', false);
      const togglesWithDisabledFreeFeature: FeatureToggles = {
        ...allEnabledToggles,
        'predictive-preload': false,
      };
      const { deps, mocks } = createDeps({
        getFeatureToggles: mock(async () => togglesWithDisabledFreeFeature),
        getSubscriptionStatus: mock(async () => status),
      });

      await bootstrapContentScript(deps);

      const expected = mergeTogglesWithEntitlements(togglesWithDisabledFreeFeature, status);
      expect(expected['predictive-preload']).toBe(false);
      expect(Object.values(expected).filter(Boolean)).toHaveLength(7);
      expect(mocks.activateAll).toHaveBeenCalledWith(
        mocks.container,
        { url: 'https://example.com/path', domain: 'example.com' },
        expected,
        undefined,
      );
    });

    it('treats expired trial as free tier and enables only free features', async () => {
      const status = createSubscriptionStatus('free', false);
      const { deps, mocks } = createDeps({
        getFeatureToggles: mock(async () => allEnabledToggles),
        getSubscriptionStatus: mock(async () => status),
      });

      await bootstrapContentScript(deps);

      const expected = mergeTogglesWithEntitlements(allEnabledToggles, status);
      expect(Object.values(expected).filter(Boolean)).toHaveLength(4);
      expect(mocks.activateAll).toHaveBeenCalledWith(
        mocks.container,
        { url: 'https://example.com/path', domain: 'example.com' },
        expected,
        undefined,
      );
    });
  });

  it('wraps bootstrap with measureAsync for bootstrap:total and bootstrap:activateAll', async () => {
    const { deps } = createDeps();
    measureAsyncCalls.length = 0;

    await bootstrapContentScript(deps);

    const ops = measureAsyncCalls.map((c) => c.op);
    expect(ops).toContain('bootstrap:total');
    expect(ops).toContain('bootstrap:activateAll');
  });

  it('measureAsync bootstrap:total includes domain metadata', async () => {
    const { deps } = createDeps();
    measureAsyncCalls.length = 0;

    await bootstrapContentScript(deps);

    const totalCall = measureAsyncCalls.find((c) => c.op === 'bootstrap:total');
    expect(totalCall).toBeDefined();
    expect(totalCall!.meta).toEqual({ domain: 'example.com' });
  });

  it('measureAsync bootstrap:activateAll includes domain and featureCount metadata', async () => {
    const { deps } = createDeps();
    measureAsyncCalls.length = 0;

    await bootstrapContentScript(deps);

    const activateCall = measureAsyncCalls.find((c) => c.op === 'bootstrap:activateAll');
    expect(activateCall).toBeDefined();
    expect((activateCall!.meta as Record<string, unknown>).domain).toBe('example.com');
    expect(typeof (activateCall!.meta as Record<string, unknown>).featureCount).toBe('number');
  });

  describe('message listener', () => {
    type MessageHandler = (
      message: unknown,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response?: unknown) => void,
    ) => unknown;

    let messageHandler: MessageHandler;
    let captured = false;

    function ensureHandler() {
      if (captured) return;
      captured = true;

      const addListener = mock((handler: MessageHandler) => {
        messageHandler = handler;
      });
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
    }

    beforeEach(() => {
      ensureHandler();
      activateOverlaysMock.mockReset();
      deactivateOverlaysMock.mockReset();
      isVisualizerActiveMock.mockReset();
      isVisualizerActiveMock.mockReturnValue(false);
      Object.defineProperty(globalThis, 'location', {
        value: { href: 'https://example.com/page' },
        configurable: true,
      });
    });

    it('enables breathing light when enableBreathingLight message is received', async () => {
      messageHandler({ type: 'enableBreathingLight' }, {} as chrome.runtime.MessageSender, () => {});

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(sendMessageMock).toHaveBeenCalledWith('getSettings');
      expect(breathingLightCtorMock).toHaveBeenCalledWith('#4A90D9');
      expect(enableBreathingLightMock).toHaveBeenCalledTimes(1);
    });

    it('activates overlays with plan when toggleVisualizer active message is received', async () => {
      const plan: ExtractionPlan = {
        version: 1,
        domain: 'example.com',
        selectors: { title: '.title' },
        transforms: [],
        contentSelector: 'body',
        stripSelectors: [],
        primaryLinkSelector: '.story > a',
      };
      sendMessageMock.mockResolvedValue(plan);

      messageHandler({ type: 'toggleVisualizer', active: true }, {} as chrome.runtime.MessageSender, () => {});
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(sendMessageMock).toHaveBeenCalledWith('getExtractionPlan', { domain: 'example.com' });
      expect(activateOverlaysMock).toHaveBeenCalledWith(plan);
    });

    it('deactivates overlays when toggleVisualizer inactive message is received', async () => {
      messageHandler({ type: 'toggleVisualizer', active: false }, {} as chrome.runtime.MessageSender, () => {});
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(deactivateOverlaysMock).toHaveBeenCalledTimes(1);
      expect(activateOverlaysMock).not.toHaveBeenCalled();
    });

    it('falls back to activateOverlays without plan when getExtractionPlan fails', async () => {
      sendMessageMock.mockRejectedValue(new Error('network error'));

      messageHandler({ type: 'toggleVisualizer', active: true }, {} as chrome.runtime.MessageSender, () => {});
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(activateOverlaysMock).toHaveBeenCalledTimes(1);
    });

    it('refreshes overlays when refreshVisualizer is received and visualizer is active', async () => {
      const plan: ExtractionPlan = {
        version: 1,
        domain: 'example.com',
        selectors: { title: '.title' },
        transforms: [],
        contentSelector: 'body',
        stripSelectors: [],
        primaryLinkSelector: '.story > a',
      };
      sendMessageMock.mockResolvedValue(plan);
      isVisualizerActiveMock.mockReturnValue(true);

      messageHandler({ type: 'refreshVisualizer' }, {} as chrome.runtime.MessageSender, () => {});
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(isVisualizerActiveMock).toHaveBeenCalledTimes(1);
      expect(sendMessageMock).toHaveBeenCalledWith('getExtractionPlan', { domain: 'example.com' });
      expect(activateOverlaysMock).toHaveBeenCalledWith(plan);
    });

    it('does not refresh overlays when refreshVisualizer is received but visualizer is inactive', async () => {
      isVisualizerActiveMock.mockReturnValue(false);

      messageHandler({ type: 'refreshVisualizer' }, {} as chrome.runtime.MessageSender, () => {});
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(isVisualizerActiveMock).toHaveBeenCalledTimes(1);
      expect(activateOverlaysMock).not.toHaveBeenCalled();
    });
  });

  describe('extraction plan resolution', () => {
    const validPlan: ExtractionPlan = {
      version: 1,
      domain: 'example.com',
      selectors: { title: '.title' },
      transforms: [],
      contentSelector: 'body',
      stripSelectors: [],
      primaryLinkSelector: '.story > a',
    };

    it('passes resolved plan to activateAll when plan has primaryLinkSelector', async () => {
      const { deps, mocks } = createDeps({
        getExtractionPlan: mock(async () => validPlan),
      });

      await bootstrapContentScript(deps);

      expect(mocks.activateAll).toHaveBeenCalledWith(
        mocks.container,
        { url: 'https://example.com/path', domain: 'example.com' },
        expect.any(Object),
        validPlan,
      );
    });

    it('treats plan without primaryLinkSelector as stale and triggers generation', async () => {
      const stalePlan: ExtractionPlan = { ...validPlan, primaryLinkSelector: '' };
      const { deps, mocks } = createDeps({
        getExtractionPlan: mock(async () => stalePlan),
      });

      await bootstrapContentScript(deps);

      expect(mocks.generateExtractionPlan).toHaveBeenCalledTimes(1);
      expect(mocks.activateAll).toHaveBeenCalledWith(
        mocks.container,
        { url: 'https://example.com/path', domain: 'example.com' },
        expect.any(Object),
        undefined,
      );
    });

    it('triggers async generation when no plan exists', async () => {
      const { deps, mocks } = createDeps({
        getExtractionPlan: mock(async () => null),
      });

      await bootstrapContentScript(deps);

      expect(mocks.generateExtractionPlan).toHaveBeenCalledTimes(1);
      expect(mocks.generateExtractionPlan).toHaveBeenCalledWith(
        'example.com',
        '<html><body>test</body></html>',
      );
    });

    it('still activates features when plan resolution fails', async () => {
      const { deps, mocks } = createDeps({
        getExtractionPlan: mock(async () => { throw new Error('network failure'); }),
      });

      const result = await bootstrapContentScript(deps);

      expect(result.activated).toBe(true);
      expect(mocks.activateAll).toHaveBeenCalledTimes(1);
    });

    it('does not trigger generation when valid plan exists', async () => {
      const { deps, mocks } = createDeps({
        getExtractionPlan: mock(async () => validPlan),
      });

      await bootstrapContentScript(deps);

      expect(mocks.generateExtractionPlan).not.toHaveBeenCalled();
    });
  });
});
