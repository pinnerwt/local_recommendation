import { onMessage } from '../../infra/messaging/rpc.ts';
import {
  isDomainWhitelisted,
  toggleDomain,
  getWhitelistedDomains,
  muteDomain,
  isDomainMuted,
  getFeatureToggles,
  toggleFeature,
  getLlmConfig,
  setLlmConfig,
  getBreathingLightColor,
  setBreathingLightColor,
  isBreathingLightEnabled,
  setBreathingLightEnabled,
} from '../../infra/storage/state-store.ts';

export function registerMessageHandlers(): void {
  onMessage('isDomainWhitelisted', async ({ data }) => {
    return isDomainWhitelisted(data.domain);
  });

  onMessage('toggleDomain', async ({ data }) => {
    return toggleDomain(data.domain);
  });

  onMessage('getWhitelistedDomains', async () => {
    return getWhitelistedDomains();
  });

  onMessage('muteDomain', async ({ data }) => {
    await muteDomain(data.domain, data.durationMs);
  });

  onMessage('isDomainMuted', async ({ data }) => {
    return isDomainMuted(data.domain);
  });

  onMessage('getFeatureToggles', async () => {
    return getFeatureToggles();
  });

  onMessage('toggleFeature', async ({ data }) => {
    await toggleFeature(data.featureId, data.enabled);
  });

  onMessage('getSettings', async () => {
    const llm = await getLlmConfig();
    const color = await getBreathingLightColor();
    const enabled = await isBreathingLightEnabled();
    return { llm, breathingLightColor: color, breathingLightEnabled: enabled };
  });

  onMessage('updateSettings', async ({ data }) => {
    if (data.llm) await setLlmConfig(data.llm);
    if (data.breathingLightColor !== undefined) await setBreathingLightColor(data.breathingLightColor);
    if (data.breathingLightEnabled !== undefined) await setBreathingLightEnabled(data.breathingLightEnabled);
  });
}
