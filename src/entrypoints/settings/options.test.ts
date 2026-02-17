import '../../test-utils/setup.ts';
import { describe, it, expect, beforeEach, mock } from 'bun:test';
import {
  createDeveloperSection,
  type DeveloperDeps,
} from './components/DeveloperSection.ts';
import {
  createLlmConfigSection,
  maskApiKey,
} from './components/LlmConfigSection.ts';
import {
  ALL_FEATURES,
  createFeatureTogglesSection,
} from './components/FeatureTogglesSection.ts';
import {
  createColorPickerSection,
  DEFAULT_COLOR,
} from './components/ColorPickerSection.ts';
import {
  createDomainFilterSection,
  filterDomains,
  isValidDomain,
} from './components/DomainFilterSection.ts';
import {
  createExtractionPlanSection,
  validatePlanJson,
} from './components/ExtractionPlanSection.ts';
import { aggregateUsage } from './components/TokenUsageSection.ts';

describe('LlmConfigSection', () => {
  it('maskApiKey shows first 3 and last 6 chars', () => {
    expect(maskApiKey('sk-abcdefghijklmnopqrstuvwxyzabc123')).toBe('sk-...abc123');
  });

  it('maskApiKey returns empty for empty string', () => {
    expect(maskApiKey('')).toBe('');
  });

  it('short keys are fully masked', () => {
    expect(maskApiKey('123456789')).toBe('***');
  });

  it('load populates state from stored config', async () => {
    const section = createLlmConfigSection({
      loadConfig: async () => ({
        url: 'https://api.openai.com/v1',
        apiKey: 'sk-test-key',
        model: 'gpt-4o-mini',
      }),
      saveConfig: async () => {},
      testConnection: async () => true,
    });

    await section.load();

    expect(section.getState()).toMatchObject({
      url: 'https://api.openai.com/v1',
      apiKey: 'sk-test-key',
      model: 'gpt-4o-mini',
    });
  });

  it('save persists config', async () => {
    const saveConfig = mock(async () => {});
    const section = createLlmConfigSection({
      loadConfig: async () => ({ url: '', apiKey: '', model: '' }),
      saveConfig,
      testConnection: async () => true,
    });

    section.update({
      url: 'https://api.example.com/v1',
      apiKey: 'sk-save',
      model: 'my-model',
    });

    await section.save();

    expect(saveConfig).toHaveBeenCalledWith({
      url: 'https://api.example.com/v1',
      apiKey: 'sk-save',
      model: 'my-model',
    });
  });

  it('test connection sets status to testing then success or error', async () => {
    let resolveTestConnection: (result: boolean) => void = () => {};
    const testConnection = mock(
      () =>
        new Promise<boolean>((resolve) => {
          resolveTestConnection = resolve;
        }),
    );

    const section = createLlmConfigSection({
      loadConfig: async () => ({ url: '', apiKey: '', model: '' }),
      saveConfig: async () => {},
      testConnection,
    });

    section.update({ url: 'https://api.example.com/v1', apiKey: 'sk-live', model: 'gpt-x' });

    const pending = section.test();
    expect(section.getState().testStatus).toBe('testing');

    resolveTestConnection(true);
    await pending;
    expect(section.getState().testStatus).toBe('success');

    testConnection.mockImplementationOnce(async () => false);
    await section.test();
    expect(section.getState().testStatus).toBe('error');
  });
});

describe('FeatureTogglesSection', () => {
  const DEFAULT_TOGGLES = {
    'predictive-preload': true,
    'web-summaries': true,
    'auto-interactions': true,
    'content-filter': true,
    'discovery-feed': true,
    'temporal-routines': true,
    'intent-labeling': true,
    'browser-agent': true,
  } as const;

  it('ALL_FEATURES lists all 8 features', () => {
    expect(ALL_FEATURES).toHaveLength(8);
    expect(ALL_FEATURES.map((feature) => feature.id)).toEqual([
      'predictive-preload',
      'web-summaries',
      'auto-interactions',
      'content-filter',
      'discovery-feed',
      'temporal-routines',
      'intent-labeling',
      'browser-agent',
    ]);
  });

  it('load returns current toggle states', async () => {
    const section = createFeatureTogglesSection({
      loadToggles: async () => ({
        ...DEFAULT_TOGGLES,
        'web-summaries': false,
      }),
      saveToggle: async () => {},
      loadShowYellow: async () => true,
      saveShowYellow: async () => {},
    });

    const toggles = await section.load();
    expect(toggles['web-summaries']).toBe(false);
    expect(toggles['browser-agent']).toBe(true);
  });

  it('toggle persists change immediately', async () => {
    const saveToggle = mock(async () => {});
    const section = createFeatureTogglesSection({
      loadToggles: async () => ({ ...DEFAULT_TOGGLES }),
      saveToggle,
      loadShowYellow: async () => true,
      saveShowYellow: async () => {},
    });

    await section.load();
    await section.toggle('web-summaries', false);

    expect(saveToggle).toHaveBeenCalledWith('web-summaries', false);
    expect(section.getToggles()['web-summaries']).toBe(false);
  });
});

describe('ColorPickerSection', () => {
  it('default color is blue', () => {
    expect(DEFAULT_COLOR).toBe('#4A90D9');
  });

  it('load returns stored color', async () => {
    const section = createColorPickerSection({
      loadColor: async () => '#112233',
      saveColor: async () => {},
    });

    const color = await section.load();
    expect(color).toBe('#112233');
  });

  it('save persists color', async () => {
    const saveColor = mock(async () => {});
    const section = createColorPickerSection({
      loadColor: async () => DEFAULT_COLOR,
      saveColor,
    });

    await section.save('#FF5500');
    expect(saveColor).toHaveBeenCalledWith('#FF5500');
  });
});

describe('DomainFilterSection', () => {
  let section: ReturnType<typeof createDomainFilterSection>;

  beforeEach(() => {
    section = createDomainFilterSection({
      loadDomains: async () => ['zeta.dev', 'alpha.dev', 'beta.dev'],
      addDomain: async () => true,
      removeDomain: async () => {},
      getMode: async () => 'whitelist',
      setMode: async () => {},
    });
  });

  it('isValidDomain accepts example.com', () => {
    expect(isValidDomain('example.com')).toBe(true);
  });

  it('isValidDomain rejects empty string', () => {
    expect(isValidDomain('')).toBe(false);
  });

  it('isValidDomain rejects not a domain', () => {
    expect(isValidDomain('not a domain')).toBe(false);
  });

  it('isValidDomain rejects URLs with protocol', () => {
    expect(isValidDomain('http://example.com')).toBe(false);
    expect(isValidDomain('https://example.com')).toBe(false);
  });

  it('filterDomains filters by substring match', () => {
    expect(filterDomains(['example.com', 'alpha.dev', 'beta.dev'], 'dev')).toEqual([
      'alpha.dev',
      'beta.dev',
    ]);
  });

  it('filterDomains returns all when search is empty', () => {
    const domains = ['example.com', 'alpha.dev'];
    expect(filterDomains(domains, '')).toEqual(domains);
  });

  it('load returns sorted domains', async () => {
    const domains = await section.load();
    expect(domains).toEqual(['alpha.dev', 'beta.dev', 'zeta.dev']);
  });
});

describe('ExtractionPlanSection', () => {
  it('validatePlanJson returns valid for correct JSON with required fields', () => {
    const result = validatePlanJson(
      JSON.stringify({
        version: 1,
        domain: 'example.com',
        selectors: { title: 'h1' },
      }),
    );

    expect(result.valid).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it('validatePlanJson returns invalid for malformed JSON', () => {
    const result = validatePlanJson('{ "version": 1');
    expect(result.valid).toBe(false);
  });

  it('validatePlanJson returns invalid for missing required fields', () => {
    const result = validatePlanJson(
      JSON.stringify({
        version: 1,
        domain: 'example.com',
      }),
    );

    expect(result.valid).toBe(false);
    expect(result.error).toContain('selectors');
  });

  it('load returns plans listed by domain', async () => {
    const section = createExtractionPlanSection({
      loadPlans: async () => [
        { domain: 'zeta.dev', plan: { version: 1 }, createdAt: 1 },
        { domain: 'alpha.dev', plan: { version: 1 }, createdAt: 2 },
      ],
      savePlan: async () => {},
      deletePlan: async () => {},
    });

    const plans = await section.load();
    expect(plans.map((plan) => plan.domain)).toEqual(['alpha.dev', 'zeta.dev']);
  });

  it('delete removes plan', async () => {
    const deletePlan = mock(async () => {});
    const section = createExtractionPlanSection({
      loadPlans: async () => [{ domain: 'example.com', plan: { version: 1 }, createdAt: 1 }],
      savePlan: async () => {},
      deletePlan,
    });

    await section.load();
    await section.delete('example.com');

    expect(deletePlan).toHaveBeenCalledWith('example.com');
    expect(section.getPlans()).toEqual([]);
  });
});

describe('TokenUsageSection', () => {
  it('aggregateUsage computes total input and output', () => {
    const result = aggregateUsage([
      { featureId: 'web-summaries', inputTokens: 10, outputTokens: 20 },
      { featureId: 'browser-agent', inputTokens: 5, outputTokens: 7 },
    ]);

    expect(result.totalInput).toBe(15);
    expect(result.totalOutput).toBe(27);
  });

  it('aggregateUsage groups by feature', () => {
    const result = aggregateUsage([
      { featureId: 'web-summaries', inputTokens: 10, outputTokens: 20 },
      { featureId: 'browser-agent', inputTokens: 5, outputTokens: 7 },
    ]);

    expect(result.byFeature['web-summaries']).toEqual({ input: 10, output: 20 });
    expect(result.byFeature['browser-agent']).toEqual({ input: 5, output: 7 });
  });

  it('aggregateUsage returns zeros for empty array', () => {
    const result = aggregateUsage([]);
    expect(result.totalInput).toBe(0);
    expect(result.totalOutput).toBe(0);
    expect(result.byFeature).toEqual({});
  });

  it('multiple entries for same feature are summed', () => {
    const result = aggregateUsage([
      { featureId: 'web-summaries', inputTokens: 1, outputTokens: 2 },
      { featureId: 'web-summaries', inputTokens: 3, outputTokens: 4 },
    ]);

    expect(result.byFeature['web-summaries']).toEqual({ input: 4, output: 6 });
  });
});

describe('DeveloperSection', () => {
  function makeDeps(overrides?: Partial<DeveloperDeps>): DeveloperDeps {
    return {
      getDebugMode: async () => false,
      setDebugMode: async () => {},
      openDebugPanel: async () => {},
      ...overrides,
    };
  }

  it('load returns current debug mode state', async () => {
    const section = createDeveloperSection(makeDeps({ getDebugMode: async () => true }));
    const enabled = await section.load();
    expect(enabled).toBe(true);
    expect(section.getDebugMode()).toBe(true);
  });

  it('load defaults to false', async () => {
    const section = createDeveloperSection(makeDeps());
    const enabled = await section.load();
    expect(enabled).toBe(false);
  });

  it('toggle persists debug mode change', async () => {
    const setDebugMode = mock(async () => {});
    const section = createDeveloperSection(makeDeps({ setDebugMode }));

    await section.load();
    await section.toggle(true);

    expect(setDebugMode).toHaveBeenCalledWith(true);
    expect(section.getDebugMode()).toBe(true);
  });

  it('toggle off after on', async () => {
    const setDebugMode = mock(async () => {});
    const section = createDeveloperSection(
      makeDeps({ getDebugMode: async () => true, setDebugMode }),
    );

    await section.load();
    expect(section.getDebugMode()).toBe(true);

    await section.toggle(false);
    expect(setDebugMode).toHaveBeenCalledWith(false);
    expect(section.getDebugMode()).toBe(false);
  });

  it('openDebugPanel calls deps.openDebugPanel', async () => {
    const openDebugPanel = mock(async () => {});
    const section = createDeveloperSection(makeDeps({ openDebugPanel }));

    await section.openDebugPanel();

    expect(openDebugPanel).toHaveBeenCalledTimes(1);
  });
});
