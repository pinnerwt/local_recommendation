import '../../test-utils/setup.ts';
import { describe, it, expect, mock, beforeEach } from 'bun:test';
import {
  SECTION_DEFINITIONS,
  createSectionDeps,
  FEATURE_LABELS,
  PERIOD_OPTIONS,
  type SectionId,
} from './section-config.ts';

function createMockSendMessage() {
  return mock(async (type: string, data?: unknown): Promise<unknown> => {
    switch (type) {
      case 'getSettings':
        return {
          llm: { url: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4o' },
          breathingLightColor: '#4A90D9',
          breathingLightEnabled: true,
          showYellowBadges: false,
        };
      case 'getFeatureToggles':
        return {
          'predictive-preload': true,
          'web-summaries': true,
          'auto-interactions': false,
          'content-filter': true,
          'discovery-feed': true,
          'temporal-routines': true,
          'intent-labeling': true,
          'browser-agent': true,
        };
      case 'getWhitelistedDomains':
        return ['alpha.dev', 'beta.dev', 'zeta.dev'];
      case 'getFilterMode':
        return 'whitelist';
      case 'setFilterMode':
        return undefined;
      case 'getExtractionPlan': {
        const domain = (data as { domain: string }).domain;
        if (domain === 'zeta.dev') {
          return null;
        }
        return {
          version: 1,
          domain,
          selectors: { title: 'h1' },
          transforms: [],
          contentSelector: 'main',
          stripSelectors: [],
        };
      }
      case 'generateExtractionPlan':
        return 'extraction-plan-job-1';
      case 'getTokenUsage':
        return [
          { featureId: 'web-summaries', inputTokens: 100, outputTokens: 200, timestamp: Date.now() },
        ];
      case 'getSubscriptionStatus':
        return {
          tier: 'free',
          trial: false,
          expiresAt: new Date('2026-12-31T00:00:00.000Z').toISOString(),
          featuresEnabled: ['predictive-preload'],
          lastValidated: Date.now(),
          cachedAt: Date.now(),
        };
      case 'getCheckoutUrl':
        return {
          checkoutUrl: 'https://checkout.stripe.com/test',
        };
      case 'getBillingPortalUrl':
        return {
          portalUrl: 'https://billing.stripe.com/test',
        };
      default:
        return undefined;
    }
  }) as unknown as typeof import('../../infra/messaging/rpc.ts').sendMessage;
}

describe('SECTION_DEFINITIONS', () => {
   it('defines exactly 10 sections', () => {
     expect(SECTION_DEFINITIONS).toHaveLength(10);
   });

  it('each section has id and title', () => {
    for (const section of SECTION_DEFINITIONS) {
      expect(typeof section.id).toBe('string');
      expect(section.id.length).toBeGreaterThan(0);
      expect(typeof section.title).toBe('string');
      expect(section.title.length).toBeGreaterThan(0);
    }
  });

   it('includes all required sections in order', () => {
     const ids = SECTION_DEFINITIONS.map((s) => s.id);
     expect(ids).toEqual([
       'subscription',
       'llm-config',
       'feature-toggles',
       'intent-labeling',
       'domain-filter',
       'breathing-light',
       'extraction-plans',
       'token-usage',
       'data-management',
       'developer',
     ]);
   });

   it('section titles are human-readable', () => {
     const titles = SECTION_DEFINITIONS.map((s) => s.title);
     expect(titles).toContain('Subscription');
     expect(titles).toContain('LLM Configuration');
     expect(titles).toContain('Feature Toggles');
     expect(titles).toContain('Intent Labeling');
     expect(titles).toContain('Domain Filter');
     expect(titles).toContain('Breathing Light');
     expect(titles).toContain('Extraction Plans');
     expect(titles).toContain('Token Usage');
     expect(titles).toContain('Data Management');
   });
});

describe('FEATURE_LABELS', () => {
  it('maps all 8 feature IDs to human-readable labels', () => {
    expect(Object.keys(FEATURE_LABELS)).toHaveLength(8);
    expect(FEATURE_LABELS['predictive-preload']).toBe('Predictive Preload');
    expect(FEATURE_LABELS['web-summaries']).toBe('Web Summaries');
    expect(FEATURE_LABELS['auto-interactions']).toBe('Auto Interactions');
    expect(FEATURE_LABELS['content-filter']).toBe('Content Filter');
    expect(FEATURE_LABELS['discovery-feed']).toBe('Discovery Feed');
    expect(FEATURE_LABELS['temporal-routines']).toBe('Temporal Routines');
    expect(FEATURE_LABELS['intent-labeling']).toBe('Intent Labeling');
    expect(FEATURE_LABELS['browser-agent']).toBe('Browser Agent');
  });
});

describe('PERIOD_OPTIONS', () => {
  it('contains all 4 period values', () => {
    expect(PERIOD_OPTIONS).toEqual(['today', 'week', 'month', 'all']);
  });
});

describe('createSectionDeps', () => {
  let mockSend: ReturnType<typeof createMockSendMessage>;

  beforeEach(() => {
    mockSend = createMockSendMessage();
  });

  it('creates llm-config deps that load from getSettings', async () => {
    const deps = createSectionDeps('llm-config', mockSend);
    const config = await deps.loadConfig();
    expect(config).toEqual({
      url: 'https://api.openai.com/v1',
      apiKey: 'sk-test',
      model: 'gpt-4o',
    });
    expect(mockSend).toHaveBeenCalledWith('getSettings');
  });

  it('creates llm-config deps that save via updateSettings', async () => {
    const deps = createSectionDeps('llm-config', mockSend);
    await deps.saveConfig({ url: 'https://x.com', apiKey: 'key', model: 'm' });
    expect(mockSend).toHaveBeenCalledWith('updateSettings', {
      llm: { url: 'https://x.com', apiKey: 'key', model: 'm' },
    });
  });

  it('creates llm-config deps with testConnection', async () => {
    const deps = createSectionDeps('llm-config', mockSend);
    expect(typeof deps.testConnection).toBe('function');
  });

  it('creates feature-toggles deps that load toggles', async () => {
    const deps = createSectionDeps('feature-toggles', mockSend);
    const toggles = await deps.loadToggles();
    expect(toggles['web-summaries']).toBe(true);
    expect(toggles['auto-interactions']).toBe(false);
    expect(mockSend).toHaveBeenCalledWith('getFeatureToggles');
  });

  it('creates feature-toggles deps that save toggle', async () => {
    const deps = createSectionDeps('feature-toggles', mockSend);
    await deps.saveToggle('web-summaries', false);
    expect(mockSend).toHaveBeenCalledWith('toggleFeature', {
      featureId: 'web-summaries',
      enabled: false,
    });
  });

  it('creates domain-filter deps that load domains', async () => {
    const deps = createSectionDeps('domain-filter', mockSend);
    const domains = await deps.loadDomains();
    expect(domains).toEqual(['alpha.dev', 'beta.dev', 'zeta.dev']);
    expect(mockSend).toHaveBeenCalledWith('getWhitelistedDomains');
  });

  it('creates domain-filter deps that add domain', async () => {
    const deps = createSectionDeps('domain-filter', mockSend);
    await deps.addDomain('example.com');
    expect(mockSend).toHaveBeenCalledWith('toggleDomain', { domain: 'example.com' });
  });

  it('creates domain-filter deps that remove domain', async () => {
    const deps = createSectionDeps('domain-filter', mockSend);
    await deps.removeDomain('old.dev');
    expect(mockSend).toHaveBeenCalledWith('toggleDomain', { domain: 'old.dev' });
  });

  it('creates domain-filter deps with getMode and setMode', async () => {
    const deps = createSectionDeps('domain-filter', mockSend);
    expect(typeof deps.getMode).toBe('function');
    expect(typeof deps.setMode).toBe('function');
  });

  it('creates breathing-light deps that load color and enabled', async () => {
    const deps = createSectionDeps('breathing-light', mockSend);
    const color = await deps.loadColor();
    expect(color).toBe('#4A90D9');
    expect(mockSend).toHaveBeenCalledWith('getSettings');
  });

   it('creates breathing-light deps that save color', async () => {
     const deps = createSectionDeps('breathing-light', mockSend);
     await deps.saveColor('#FF0000');
     expect(mockSend).toHaveBeenCalledWith('updateSettings', {
       breathingLightColor: '#FF0000',
     });
   });

   it('creates intent-labeling deps that load showYellowBadges from getSettings', async () => {
     const deps = createSectionDeps('intent-labeling', mockSend);
     const showYellow = await deps.loadShowYellow();
     expect(showYellow).toBe(false);
     expect(mockSend).toHaveBeenCalledWith('getSettings');
   });

   it('creates intent-labeling deps that save showYellowBadges via updateSettings', async () => {
     const deps = createSectionDeps('intent-labeling', mockSend);
     await deps.saveShowYellow(true);
     expect(mockSend).toHaveBeenCalledWith('updateSettings', { showYellowBadges: true });
   });

   it('creates extraction-plans deps with load, save, delete', () => {
    const deps = createSectionDeps('extraction-plans', mockSend);
    expect(typeof deps.loadPlans).toBe('function');
    expect(typeof deps.savePlan).toBe('function');
    expect(typeof deps.deletePlan).toBe('function');
  });

  it('extraction-plans loadPlans fetches whitelisted domains then per-domain plans', async () => {
    const deps = createSectionDeps('extraction-plans', mockSend);

    const plans = await deps.loadPlans();

    expect(plans.map((item) => item.domain)).toEqual(['alpha.dev', 'beta.dev']);
    expect(mockSend).toHaveBeenCalledWith('getWhitelistedDomains');
    expect(mockSend).toHaveBeenCalledWith('getExtractionPlan', { domain: 'alpha.dev' });
    expect(mockSend).toHaveBeenCalledWith('getExtractionPlan', { domain: 'beta.dev' });
    expect(mockSend).toHaveBeenCalledWith('getExtractionPlan', { domain: 'zeta.dev' });

    const firstCall = (mockSend as unknown as ReturnType<typeof mock>).mock.calls[0] as
      | unknown[]
      | undefined;
    expect(firstCall?.[0]).toBe('getWhitelistedDomains');
  });

  it('extraction-plans savePlan delegates to generateExtractionPlan', async () => {
    const deps = createSectionDeps('extraction-plans', mockSend);

    await deps.savePlan('alpha.dev', { version: 1, selectors: { title: 'h1' } });

    expect(mockSend).toHaveBeenCalledWith('generateExtractionPlan', {
      domain: 'alpha.dev',
      html: JSON.stringify({ version: 1, selectors: { title: 'h1' } }),
    });
  });

  it('creates token-usage deps that load by period', async () => {
    const deps = createSectionDeps('token-usage', mockSend);
    const result = await deps.getUsage('today');
    expect(result).toHaveLength(1);
    expect(result[0]?.featureId).toBe('web-summaries');
    expect(mockSend).toHaveBeenCalledWith('getTokenUsage', { period: 'today' });
  });

  it('creates subscription deps that call subscription endpoints', async () => {
    const deps = createSectionDeps('subscription', mockSend);

    await deps.getSubscriptionStatus();
    await deps.getCheckoutUrl('monthly', '');
    await deps.getBillingPortalUrl();
    await deps.openBackgroundTab('https://example.com');

    expect(mockSend).toHaveBeenCalledWith('getSubscriptionStatus');
    expect(mockSend).toHaveBeenCalledWith('getCheckoutUrl', { plan: 'monthly', email: '' });
    expect(mockSend).toHaveBeenCalledWith('getBillingPortalUrl');
    expect(mockSend).toHaveBeenCalledWith('openBackgroundTab', { url: 'https://example.com' });
  });
});

describe('section collapsibility', () => {
  it('SECTION_DEFINITIONS ids are unique', () => {
    const ids = SECTION_DEFINITIONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

   it('all section IDs are valid SectionId type values', () => {
     const validIds: SectionId[] = [
       'subscription',
       'llm-config',
       'feature-toggles',
       'intent-labeling',
       'domain-filter',
       'breathing-light',
       'extraction-plans',
       'token-usage',
       'data-management',
       'developer',
     ];
     for (const section of SECTION_DEFINITIONS) {
       expect(validIds).toContain(section.id);
     }
   });
});
