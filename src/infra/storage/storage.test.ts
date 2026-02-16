import { describe, it, expect } from 'bun:test';
import '../../test-utils/setup.ts';
import type { LlmConfig, FeatureToggles } from '../messaging/contracts.ts';
import {
  DEFAULT_LLM_CONFIG,
  DEFAULT_FEATURE_TOGGLES,
} from './settings.ts';

describe('default settings values', () => {
  it('LLM config defaults to empty strings', () => {
    expect(DEFAULT_LLM_CONFIG.url).toBe('');
    expect(DEFAULT_LLM_CONFIG.apiKey).toBe('');
    expect(DEFAULT_LLM_CONFIG.model).toBe('');
  });

  it('all features are enabled by default', () => {
    const keys = Object.keys(DEFAULT_FEATURE_TOGGLES) as Array<
      keyof FeatureToggles
    >;
    expect(keys).toHaveLength(8);
    keys.forEach((key) => {
      expect(DEFAULT_FEATURE_TOGGLES[key]).toBe(true);
    });
  });
});

describe('storage item definitions', () => {
  it('llmConfig is defined for local storage', async () => {
    const { llmConfig } = await import('./settings.ts');
    expect(llmConfig).toBeDefined();
  });

  it('domainWhitelist is defined for local storage', async () => {
    const { domainWhitelist } = await import('./settings.ts');
    expect(domainWhitelist).toBeDefined();
  });

  it('featureToggles is defined for local storage', async () => {
    const { featureToggles } = await import('./settings.ts');
    expect(featureToggles).toBeDefined();
  });

  it('breathingLightColor is defined for local storage', async () => {
    const { breathingLightColor } = await import('./settings.ts');
    expect(breathingLightColor).toBeDefined();
  });

  it('breathingLightEnabled is defined for local storage', async () => {
    const { breathingLightEnabled } = await import('./settings.ts');
    expect(breathingLightEnabled).toBeDefined();
  });

  it('showYellowBadges is defined for local storage', async () => {
    const { showYellowBadges } = await import('./settings.ts');
    expect(showYellowBadges).toBeDefined();
  });

  it('muteUntil is defined for session storage', async () => {
    const { muteUntil } = await import('./settings.ts');
    expect(muteUntil).toBeDefined();
  });
});

describe('state store operations', () => {
  it('getLlmConfig returns default when empty', async () => {
    const { getLlmConfig } = await import('./state-store.ts');
    const config = await getLlmConfig();
    expect(config.url).toBe('');
    expect(config.apiKey).toBe('');
    expect(config.model).toBe('');
  });

  it('setLlmConfig updates partial config', async () => {
    const { getLlmConfig, setLlmConfig } = await import('./state-store.ts');
    await setLlmConfig({ url: 'http://localhost:11434/v1', model: 'llama3' });
    const config = await getLlmConfig();
    expect(config.url).toBe('http://localhost:11434/v1');
    expect(config.model).toBe('llama3');
  });

  it('toggleDomain adds then removes domain', async () => {
    const { isDomainWhitelisted, toggleDomain, getWhitelistedDomains } =
      await import('./state-store.ts');

    const added = await toggleDomain('example.com');
    expect(added).toBe(true);
    expect(await isDomainWhitelisted('example.com')).toBe(true);

    const removed = await toggleDomain('example.com');
    expect(removed).toBe(false);
    expect(await isDomainWhitelisted('example.com')).toBe(false);
  });

  it('non-whitelisted domain returns false', async () => {
    const { isDomainWhitelisted } = await import('./state-store.ts');
    expect(await isDomainWhitelisted('unknown.org')).toBe(false);
  });

  it('getFeatureToggles returns defaults', async () => {
    const { getFeatureToggles } = await import('./state-store.ts');
    const toggles = await getFeatureToggles();
    expect(toggles['web-summaries']).toBe(true);
    expect(toggles['browser-agent']).toBe(true);
  });

  it('toggleFeature disables a feature', async () => {
    const { getFeatureToggles, toggleFeature } = await import(
      './state-store.ts'
    );
    await toggleFeature('web-summaries', false);
    const toggles = await getFeatureToggles();
    expect(toggles['web-summaries']).toBe(false);
  });

  it('muteDomain sets expiry and isDomainMuted checks it', async () => {
    const { muteDomain, isDomainMuted } = await import('./state-store.ts');
    await muteDomain('example.com', 3600_000);
    expect(await isDomainMuted('example.com')).toBe(true);
  });

  it('expired mute returns false', async () => {
    const { isDomainMuted } = await import('./state-store.ts');
    const { muteUntil } = await import('./settings.ts');
    await muteUntil.setValue({ 'expired.com': Date.now() - 1000 });
    expect(await isDomainMuted('expired.com')).toBe(false);
  });

  it('getFilterMode defaults to whitelist', async () => {
    const { getFilterMode } = await import('./state-store.ts');
    expect(await getFilterMode()).toBe('whitelist');
  });

  it('setFilterMode updates mode to blacklist', async () => {
    const { getFilterMode, setFilterMode } = await import('./state-store.ts');
    await setFilterMode('blacklist');
    expect(await getFilterMode()).toBe('blacklist');
  });

  it('isDomainWhitelisted returns true for listed domain in whitelist mode', async () => {
    const { isDomainWhitelisted, toggleDomain, setFilterMode } = await import('./state-store.ts');
    await setFilterMode('whitelist');
    await toggleDomain('example.com');
    expect(await isDomainWhitelisted('example.com')).toBe(true);
  });

  it('isDomainWhitelisted returns false for unlisted domain in whitelist mode', async () => {
    const { isDomainWhitelisted, setFilterMode } = await import('./state-store.ts');
    await setFilterMode('whitelist');
    expect(await isDomainWhitelisted('unknown.org')).toBe(false);
  });

  it('isDomainWhitelisted returns true for unlisted domain in blacklist mode', async () => {
    const { isDomainWhitelisted, setFilterMode } = await import('./state-store.ts');
    await setFilterMode('blacklist');
    expect(await isDomainWhitelisted('productive.dev')).toBe(true);
  });

  it('isDomainWhitelisted returns false for blacklisted domain in blacklist mode', async () => {
    const { isDomainWhitelisted, toggleDomain, setFilterMode } = await import('./state-store.ts');
    await setFilterMode('blacklist');
    await toggleDomain('distraction.com');
    expect(await isDomainWhitelisted('distraction.com')).toBe(false);
  });

  it('toggleDomain operates on whitelist in whitelist mode', async () => {
    const { toggleDomain, setFilterMode } = await import('./state-store.ts');
    const { domainWhitelist, domainBlacklist } = await import('./settings.ts');
    await setFilterMode('whitelist');
    const added = await toggleDomain('wl.dev');
    expect(added).toBe(true);
    expect((await domainWhitelist.getValue())).toContain('wl.dev');
    expect((await domainBlacklist.getValue())).not.toContain('wl.dev');
  });

  it('toggleDomain operates on blacklist in blacklist mode', async () => {
    const { toggleDomain, setFilterMode } = await import('./state-store.ts');
    const { domainWhitelist, domainBlacklist } = await import('./settings.ts');
    await setFilterMode('blacklist');
    const added = await toggleDomain('bl.dev');
    expect(added).toBe(true);
    expect((await domainBlacklist.getValue())).toContain('bl.dev');
    expect((await domainWhitelist.getValue())).not.toContain('bl.dev');
  });

  it('toggleDomain removes from blacklist on second call', async () => {
    const { toggleDomain, setFilterMode } = await import('./state-store.ts');
    const { domainBlacklist } = await import('./settings.ts');
    await setFilterMode('blacklist');
    await toggleDomain('remove.me');
    const removed = await toggleDomain('remove.me');
    expect(removed).toBe(false);
    expect((await domainBlacklist.getValue())).not.toContain('remove.me');
  });

  it('getWhitelistedDomains returns whitelist in whitelist mode', async () => {
    const { getWhitelistedDomains, toggleDomain, setFilterMode } = await import('./state-store.ts');
    await setFilterMode('whitelist');
    await toggleDomain('wl-list.dev');
    const list = await getWhitelistedDomains();
    expect(list).toContain('wl-list.dev');
  });

  it('getWhitelistedDomains returns blacklist in blacklist mode', async () => {
    const { getWhitelistedDomains, toggleDomain, setFilterMode } = await import('./state-store.ts');
    await setFilterMode('blacklist');
    await toggleDomain('bl-list.dev');
    const list = await getWhitelistedDomains();
    expect(list).toContain('bl-list.dev');
  });

  it('getBreathingLightColor returns default blue', async () => {
    const { getBreathingLightColor } = await import('./state-store.ts');
    const color = await getBreathingLightColor();
    expect(color).toBe('#3b82f6');
  });

  it('setBreathingLightColor updates color', async () => {
    const { getBreathingLightColor, setBreathingLightColor } = await import(
      './state-store.ts'
    );
    await setBreathingLightColor('#ff0000');
    expect(await getBreathingLightColor()).toBe('#ff0000');
  });
});
