import type { ToneProfile } from './types.ts';

export interface ToneProfileStorageDeps {
  get: (storeName: 'emotionPreferences', key: string) => Promise<unknown | undefined>;
  put: (storeName: 'emotionPreferences', record: unknown) => Promise<unknown>;
}

export interface ToneProfileStorage {
  load(): Promise<ToneProfile | undefined>;
  save(profile: ToneProfile): Promise<void>;
}

const PROFILE_KEY = 'currentProfile';

export function createToneProfileStorage(deps: ToneProfileStorageDeps): ToneProfileStorage {
  async function load(): Promise<ToneProfile | undefined> {
    const record = await deps.get('emotionPreferences', PROFILE_KEY);
    if (!record) return undefined;
    return (record as { id: string; profile: ToneProfile }).profile;
  }

  async function save(profile: ToneProfile): Promise<void> {
    await deps.put('emotionPreferences', {
      id: PROFILE_KEY,
      profile,
      timestamp: Date.now(),
    });
  }

  return { load, save };
}
