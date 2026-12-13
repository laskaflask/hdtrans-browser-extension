// Translation settings, kept apart from lib/storage.ts. That module also defines the Drive
// session item, and content scripts may not read storage.session, so they import this file only.
import { storage } from '#imports';
import { migrateSettings, resolveSettings, SETTINGS_KEY } from './settings-sync';

export type Speech = 'strict' | 'soft';

export interface Settings {
  /** The speech level of text inside 「」. */
  speech: Speech;
  /** Also translate title, alt, placeholder and aria-label attributes. */
  translateAttributes: boolean;
  /** Keep translating content added after the page was translated. */
  observeMutations: boolean;
  /** Make text that is waiting to be translated pulse until it is. */
  showProgress: boolean;
  /** Keep the original text and show the translation after it. */
  bilingual: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  speech: 'strict',
  translateAttributes: true,
  observeMutations: true,
  showProgress: true,
  bilingual: false,
};

/** Translation settings follow the browser account (storage.sync). Reading never writes: an
 *  `init` would store a default on a fresh device and sync could push it over the account's
 *  settings. Readers use getSettings, which falls back to the old local value until migrated. */
export const settingsItem = storage.defineItem<Settings | null>(`sync:${SETTINGS_KEY}`, { fallback: null });

/** Moves settings saved in storage.local by older versions to storage.sync. Idempotent. */
export function migrateLegacySettings(): Promise<void> {
  const area = (prefix: 'local' | 'sync') => ({
    get: (key: string) => storage.getItem(`${prefix}:${key}`),
    set: (key: string, value: unknown) => storage.setItem(`${prefix}:${key}`, value),
    remove: (key: string) => storage.removeItem(`${prefix}:${key}`),
  });
  return migrateSettings(area('local'), area('sync'));
}

export async function getSettings(): Promise<Settings> {
  const [synced, legacy] = await Promise.all([
    settingsItem.getValue(),
    storage.getItem<Partial<Settings>>(`local:${SETTINGS_KEY}`),
  ]);
  return resolveSettings(DEFAULT_SETTINGS, synced, legacy);
}
