import { describe, it, expect, beforeEach, mock } from 'bun:test';
import '../../test-utils/setup.ts';
import {
  isDomainWhitelisted,
  toggleDomain,
  getWhitelistedDomains,
  muteDomain,
  isDomainMuted,
} from '../../infra/storage/state-store.ts';
import { extractDomain, handleIconClick, updateIconForTab } from './icon-toggle.ts';

const defineBackgroundMock = <T>(factory: () => T): T => factory();
(globalThis as Record<string, unknown>).defineBackground = defineBackgroundMock;

let applyBreathingLightToTabs: ((tabUrl: string) => Promise<void>) | undefined;

const loadBackgroundModule = async () => {
  if (!applyBreathingLightToTabs) {
    const mod = await import('./index.ts');
    applyBreathingLightToTabs = (mod as Record<string, unknown>).applyBreathingLightToTabs as
      | ((tabUrl: string) => Promise<void>)
      | undefined;
  }
};

describe('Domain whitelist CRUD via state-store', () => {
  it('domains are blacklisted by default', async () => {
    expect(await isDomainWhitelisted('example.com')).toBe(false);
  });

  it('adds domain to whitelist', async () => {
    const added = await toggleDomain('example.com');
    expect(added).toBe(true);
    expect(await isDomainWhitelisted('example.com')).toBe(true);
  });

  it('removes domain from whitelist on second toggle', async () => {
    await toggleDomain('test.com');
    const removed = await toggleDomain('test.com');
    expect(removed).toBe(false);
    expect(await isDomainWhitelisted('test.com')).toBe(false);
  });

  it('lists all whitelisted domains', async () => {
    await toggleDomain('a.com');
    await toggleDomain('b.com');
    const list = await getWhitelistedDomains();
    expect(list).toContain('a.com');
    expect(list).toContain('b.com');
  });

  it('persists whitelist to chrome.storage.local', async () => {
    await toggleDomain('persist.com');
    const raw = await chrome.storage.local.get(undefined);
    const entries = Object.entries(raw);
    const whitelistEntry = entries.find(([_, v]) =>
      Array.isArray(v) && (v as string[]).includes('persist.com'),
    );
    expect(whitelistEntry).toBeDefined();
  });
});

describe('extractDomain', () => {
  it('extracts hostname from URL', () => {
    expect(extractDomain('https://example.com/page')).toBe('example.com');
  });

  it('extracts hostname with subdomain', () => {
    expect(extractDomain('https://sub.example.com')).toBe('sub.example.com');
  });

  it('returns null for invalid URL', () => {
    expect(extractDomain('not-a-url')).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(extractDomain('')).toBeNull();
  });
});

describe('Icon toggle', () => {
  let setIconMock: ReturnType<typeof mock>;

  beforeEach(() => {
    setIconMock = mock(async () => {});
    (globalThis as Record<string, unknown>).chrome = {
      ...(globalThis as Record<string, unknown>).chrome as object,
      action: {
        setIcon: setIconMock,
        onClicked: {
          addListener: () => {},
          removeListener: () => {},
          hasListener: () => false,
        },
      },
      tabs: {
        query: mock(async () => []),
        onActivated: { addListener: () => {} },
        onUpdated: { addListener: () => {} },
      },
    };
  });

  it('sets active icon for whitelisted domain', async () => {
    await toggleDomain('active.com');
    await updateIconForTab(1, 'https://active.com/page');
    expect(setIconMock).toHaveBeenCalledTimes(1);
    const arg = setIconMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(arg.tabId).toBe(1);
    const path = arg.path as Record<string, string>;
    expect(path[16]).toContain('active');
  });

  it('sets inactive icon for non-whitelisted domain', async () => {
    await updateIconForTab(2, 'https://unknown.com');
    expect(setIconMock).toHaveBeenCalledTimes(1);
    const arg = setIconMock.mock.calls[0]?.[0] as Record<string, unknown>;
    const path = arg.path as Record<string, string>;
    expect(path[16]).toContain('inactive');
  });

  it('toggles domain on icon click and returns new state', async () => {
    const tab = { id: 1, url: 'https://click.com/page' } as chrome.tabs.Tab;

    const result1 = await handleIconClick(tab);
    expect(result1).toBe(true);
    expect(await isDomainWhitelisted('click.com')).toBe(true);

    const result2 = await handleIconClick(tab);
    expect(result2).toBe(false);
    expect(await isDomainWhitelisted('click.com')).toBe(false);
  });

  it('returns false for tab without URL', async () => {
    const tab = { id: 1 } as chrome.tabs.Tab;
    expect(await handleIconClick(tab)).toBe(false);
  });
});

describe('Mute functionality', () => {
  it('mutes a domain for specified duration', async () => {
    await muteDomain('mute.com', 3_600_000);
    expect(await isDomainMuted('mute.com')).toBe(true);
  });

  it('reports non-muted domain as not muted', async () => {
    expect(await isDomainMuted('fresh.com')).toBe(false);
  });

  it('uses session storage (not local) for mute state', async () => {
    await muteDomain('session.com', 3_600_000);
    const sessionData = await chrome.storage.session.get(undefined);
    const values = Object.values(sessionData);
    const hasMuteEntry = values.some(
      (v) => typeof v === 'object' && v !== null && 'session.com' in (v as Record<string, unknown>),
    );
    expect(hasMuteEntry).toBe(true);
  });

  it('mute expires after duration passes', async () => {
    const originalNow = Date.now;
    const baseTime = Date.now();

    Date.now = () => baseTime;
    await muteDomain('expire.com', 1000);

    Date.now = () => baseTime + 1001;
    expect(await isDomainMuted('expire.com')).toBe(false);

    Date.now = originalNow;
  });
});

describe('background breathing light wiring', () => {
  beforeEach(async () => {
    await loadBackgroundModule();
  });

  it('applyBreathingLight queries matching tabs and sends enable message', async () => {
    const queryMock = mock(async () => [{ id: 11 }, { id: 22 }, { id: undefined }]);
    const sendMessageMock = mock(async () => {});

    (globalThis as Record<string, unknown>).chrome = {
      ...(globalThis as Record<string, unknown>).chrome as object,
      tabs: {
        query: queryMock,
        sendMessage: sendMessageMock,
      },
    };

    expect(applyBreathingLightToTabs).toBeDefined();
    await applyBreathingLightToTabs?.('https://example.com/*');

    expect(queryMock).toHaveBeenCalledWith({ url: 'https://example.com/*' });
    expect(sendMessageMock).toHaveBeenCalledTimes(2);
    expect(sendMessageMock).toHaveBeenCalledWith(11, { type: 'enableBreathingLight' });
    expect(sendMessageMock).toHaveBeenCalledWith(22, { type: 'enableBreathingLight' });
  });
});
