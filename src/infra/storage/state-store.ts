import {
  llmConfig,
  domainWhitelist,
  featureToggles,
  breathingLightColor,
  breathingLightEnabled,
  muteUntil,
} from './settings.ts';
import type { LlmConfig, FeatureToggles, FeatureId } from '../messaging/contracts.ts';

export async function getLlmConfig(): Promise<LlmConfig> {
  return llmConfig.getValue();
}

export async function setLlmConfig(config: Partial<LlmConfig>): Promise<void> {
  const current = await llmConfig.getValue();
  await llmConfig.setValue({ ...current, ...config });
}

export async function isDomainWhitelisted(domain: string): Promise<boolean> {
  const list = await domainWhitelist.getValue();
  return list.includes(domain);
}

export async function toggleDomain(domain: string): Promise<boolean> {
  const list = await domainWhitelist.getValue();
  const idx = list.indexOf(domain);
  if (idx >= 0) {
    list.splice(idx, 1);
    await domainWhitelist.setValue(list);
    return false;
  }
  await domainWhitelist.setValue([...list, domain]);
  return true;
}

export async function getWhitelistedDomains(): Promise<string[]> {
  return domainWhitelist.getValue();
}

export async function getFeatureToggles(): Promise<FeatureToggles> {
  return featureToggles.getValue();
}

export async function toggleFeature(
  featureId: FeatureId,
  enabled: boolean,
): Promise<void> {
  const current = await featureToggles.getValue();
  await featureToggles.setValue({ ...current, [featureId]: enabled });
}

export async function getBreathingLightColor(): Promise<string> {
  return breathingLightColor.getValue();
}

export async function setBreathingLightColor(color: string): Promise<void> {
  await breathingLightColor.setValue(color);
}

export async function isBreathingLightEnabled(): Promise<boolean> {
  return breathingLightEnabled.getValue();
}

export async function setBreathingLightEnabled(enabled: boolean): Promise<void> {
  await breathingLightEnabled.setValue(enabled);
}

export async function muteDomain(
  domain: string,
  durationMs: number,
): Promise<void> {
  const current = await muteUntil.getValue();
  await muteUntil.setValue({
    ...current,
    [domain]: Date.now() + durationMs,
  });
}

export async function isDomainMuted(domain: string): Promise<boolean> {
  const mutes = await muteUntil.getValue();
  const until = mutes[domain];
  if (!until) return false;
  if (Date.now() >= until) {
    const updated = { ...mutes };
    delete updated[domain];
    await muteUntil.setValue(updated);
    return false;
  }
  return true;
}

export function watchDomainWhitelist(
  callback: (newValue: string[], oldValue: string[]) => void,
) {
  return domainWhitelist.watch((newVal, oldVal) => {
    callback(newVal ?? [], oldVal ?? []);
  });
}

export function watchFeatureToggles(
  callback: (newValue: FeatureToggles, oldValue: FeatureToggles) => void,
) {
  return featureToggles.watch((newVal, oldVal) => {
    callback(
      newVal ?? ({} as FeatureToggles),
      oldVal ?? ({} as FeatureToggles),
    );
  });
}
