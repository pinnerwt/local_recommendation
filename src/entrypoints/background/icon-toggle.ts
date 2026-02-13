/// <reference types="chrome-types" />

import { isDomainWhitelisted, toggleDomain } from '../../infra/storage/state-store.ts';

const ACTIVE_ICON = { path: { 16: '/icons/active-16.png', 32: '/icons/active-32.png' } };
const INACTIVE_ICON = { path: { 16: '/icons/inactive-16.png', 32: '/icons/inactive-32.png' } };

export function extractDomain(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export async function updateIconForTab(tabId: number, url: string | undefined): Promise<void> {
  if (!url) return;
  const domain = extractDomain(url);
  if (!domain) return;

  const whitelisted = await isDomainWhitelisted(domain);
  await chrome.action.setIcon({
    ...whitelisted ? ACTIVE_ICON : INACTIVE_ICON,
    tabId,
  });
}

export async function handleIconClick(tab: chrome.tabs.Tab): Promise<boolean> {
  const url = tab.url;
  if (!url) return false;
  const domain = extractDomain(url);
  if (!domain) return false;

  const nowWhitelisted = await toggleDomain(domain);

  if (tab.id !== undefined) {
    await updateIconForTab(tab.id, url);
  }

  return nowWhitelisted;
}

export function registerIconToggle(): void {
  chrome.action.onClicked.addListener((tab: chrome.tabs.Tab) => {
    void handleIconClick(tab);
  });

  chrome.tabs.onActivated.addListener(async (info: { tabId: number }) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      await updateIconForTab(info.tabId, tab.url);
    }
  });

  chrome.tabs.onUpdated.addListener(
    async (tabId: number, _change: Record<string, unknown>, tab: chrome.tabs.Tab) => {
      if (tab.url) {
        await updateIconForTab(tabId, tab.url);
      }
    },
  );
}
