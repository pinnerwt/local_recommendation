export function setupBrowserMock() {
  const createEvent = () => {
    const handlers: Array<(...args: unknown[]) => void> = [];
    return {
      addListener: (fn: (...args: unknown[]) => void) => {
        handlers.push(fn);
      },
      removeListener: (fn: (...args: unknown[]) => void) => {
        const idx = handlers.indexOf(fn);
        if (idx >= 0) handlers.splice(idx, 1);
      },
      hasListener: (fn: (...args: unknown[]) => void) => handlers.includes(fn),
      _fire: (...args: unknown[]) => handlers.forEach((h) => h(...args)),
    };
  };

  const createStorageArea = () => {
    const store: Record<string, unknown> = {};
    const onChanged = createEvent();
    return {
      get: async (keys?: string | string[] | Record<string, unknown> | null) => {
        if (keys === null || keys === undefined) return { ...store };
        if (typeof keys === 'string') {
          return keys in store ? { [keys]: store[keys] } : {};
        }
        if (Array.isArray(keys)) {
          const result: Record<string, unknown> = {};
          for (const k of keys) {
            if (k in store) result[k] = store[k];
          }
          return result;
        }
        const result: Record<string, unknown> = {};
        for (const [k, defaultVal] of Object.entries(keys)) {
          result[k] = k in store ? store[k] : defaultVal;
        }
        return result;
      },
      set: async (items: Record<string, unknown>) => {
        const changes: Record<string, { oldValue?: unknown; newValue: unknown }> = {};
        for (const [k, v] of Object.entries(items)) {
          changes[k] = { oldValue: store[k], newValue: v };
          store[k] = v;
        }
        onChanged._fire(changes);
      },
      remove: async (keys: string | string[]) => {
        const keyList = typeof keys === 'string' ? [keys] : keys;
        for (const k of keyList) delete store[k];
      },
      clear: async () => {
        for (const k of Object.keys(store)) delete store[k];
      },
      onChanged,
      _store: store,
    };
  };

  const mockPort = {
    name: 'test',
    postMessage: () => {},
    disconnect: () => {},
    onMessage: createEvent(),
    onDisconnect: createEvent(),
  };

  const runtime = {
    id: 'test-extension-id',
    connect: (_opts?: { name?: string }) => mockPort,
    sendMessage: async () => undefined,
    onMessage: createEvent(),
    onConnect: createEvent(),
    onInstalled: createEvent(),
    onStartup: createEvent(),
    getURL: (path: string) => `chrome-extension://test-id${path}`,
    getManifest: () => ({ manifest_version: 3 }),
  };

  const storage = {
    local: createStorageArea(),
    session: createStorageArea(),
    sync: createStorageArea(),
    managed: createStorageArea(),
    onChanged: createEvent(),
  };

  const mockChrome = {
    runtime,
    storage,
    tabs: {
      query: async () => [],
      sendMessage: async () => {},
      create: async () => ({ id: 1 }),
      update: async () => ({}),
      onUpdated: createEvent(),
      onActivated: createEvent(),
    },
    scripting: {
      executeScript: async () => [],
    },
    action: { setIcon: async () => {}, onClicked: createEvent() },
    alarms: { create: () => {}, onAlarm: createEvent() },
    notifications: { create: async () => '', onClicked: createEvent() },
    offscreen: { createDocument: async () => {} },
    sidePanel: { setPanelBehavior: async () => {} },
  };

  (globalThis as Record<string, unknown>).chrome = mockChrome;
  (globalThis as Record<string, unknown>).browser = mockChrome;

  if (!('screen' in globalThis) || !(globalThis as Record<string, unknown>).screen) {
    (globalThis as Record<string, unknown>).screen = { width: 1920, height: 1080 };
  }

  return mockChrome;
}
