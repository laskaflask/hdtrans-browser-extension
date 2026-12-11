/** One-time move of the settings from storage.local to storage.sync. Kept free of the
 *  extension runtime so it can be tested with plain objects. */

export interface KeyValueArea {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

export const SETTINGS_KEY = 'settings';

/** Sync keeps a value that is already there (it may have come from another device); otherwise
 *  the old local value is copied over. The local key is removed either way. Safe to repeat. */
export async function migrateSettings(local: KeyValueArea, sync: KeyValueArea): Promise<void> {
  const old = await local.get(SETTINGS_KEY);
  if (old === undefined || old === null) return;
  const current = await sync.get(SETTINGS_KEY);
  if (current === undefined || current === null) await sync.set(SETTINGS_KEY, old);
  await local.remove(SETTINGS_KEY);
}

/** What a reader sees: the synced value, else the not yet migrated local one, else the defaults.
 *  Pure, so reading never has to store anything. */
export function resolveSettings<T extends object>(defaults: T, synced?: Partial<T> | null, legacy?: Partial<T> | null): T {
  return { ...defaults, ...(synced ?? legacy ?? {}) };
}
