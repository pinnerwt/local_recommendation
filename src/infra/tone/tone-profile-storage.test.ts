import { describe, it, expect, beforeEach, mock } from 'bun:test';
import type { ToneProfile } from './types.ts';
import {
  createToneProfileStorage,
  type ToneProfileStorageDeps,
  type ToneProfileStorage,
} from './tone-profile-storage.ts';

const sampleProfile: ToneProfile = {
  formality: 'casual',
  verbosity: 'concise',
  sentiment: 'positive',
  emotions: { joy: 0.8, optimism: 0.6 },
  dominantEmotions: [
    { label: 'joy', score: 0.8 },
    { label: 'optimism', score: 0.6 },
  ],
};

describe('createToneProfileStorage', () => {
  let getMock: ReturnType<typeof mock>;
  let putMock: ReturnType<typeof mock>;
  let deps: ToneProfileStorageDeps;
  let storage: ToneProfileStorage;

  beforeEach(() => {
    getMock = mock(async () => undefined);
    putMock = mock(async () => undefined);
    deps = { get: getMock, put: putMock };
    storage = createToneProfileStorage(deps);
  });

  it('load returns undefined when no record exists', async () => {
    const result = await storage.load();

    expect(result).toBeUndefined();
    expect(getMock).toHaveBeenCalledWith('emotionPreferences', 'currentProfile');
  });

  it('load returns ToneProfile when record exists', async () => {
    getMock = mock(async () => ({ id: 'currentProfile', profile: sampleProfile, timestamp: 1000 }));
    deps = { get: getMock, put: putMock };
    storage = createToneProfileStorage(deps);

    const result = await storage.load();

    expect(result).toEqual(sampleProfile);
  });

  it('save puts record with correct key and structure', async () => {
    await storage.save(sampleProfile);

    expect(putMock).toHaveBeenCalledTimes(1);
    const record = putMock.mock.calls[0]![1];
    expect(record.id).toBe('currentProfile');
    expect(record.profile).toEqual(sampleProfile);
  });

  it('round-trip: save then load returns same profile', async () => {
    let stored: unknown = undefined;
    putMock = mock(async (_store: string, record: unknown) => { stored = record; });
    getMock = mock(async () => stored);
    deps = { get: getMock, put: putMock };
    storage = createToneProfileStorage(deps);

    await storage.save(sampleProfile);
    const loaded = await storage.load();

    expect(loaded).toEqual(sampleProfile);
  });

  it('save includes timestamp in record', async () => {
    const before = Date.now();
    await storage.save(sampleProfile);
    const after = Date.now();

    const record = putMock.mock.calls[0]![1];
    expect(record.timestamp).toBeGreaterThanOrEqual(before);
    expect(record.timestamp).toBeLessThanOrEqual(after);
  });
});
