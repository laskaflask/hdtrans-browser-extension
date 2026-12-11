import { storage } from '#imports';
import type { DictRule } from './dictionary';
import { DEFAULT_SYNC_STATE, type DriveSyncState, type SyncToken } from './drive-sync';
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

// storage.local: dictionaries can outgrow storage.sync's per-item quota.
export const dictRulesItem = storage.defineItem<DictRule[]>('local:dictRules', { fallback: [] });

/** Sites translated automatically (site keys, see lib/sites.ts). Only counts while the browser
 *  still holds the site's host permission; the user can take it back in the browser. */
export const autoSitesItem = storage.defineItem<string[]>('local:autoSites', { fallback: [] });

/** Sites whose permission request is still unanswered. The prompt can close the popup, so the
 *  background moves a site to autoSitesItem when the browser grants exactly its permission. */
export const pendingSitesItem = storage.defineItem<string[]>('local:pendingAutoSites', { fallback: [] });

/** Frame origin patterns the user allowed so cross-origin embeds translate, such as
 *  "https://platform.twitter.com/*". Kept so the options page can show and revoke them. */
export const frameOriginsItem = storage.defineItem<string[]>('local:frameOrigins', { fallback: [] });

/** Changes a list of keys, keeping each key once. */
export async function updateSites(
  item: { getValue(): Promise<string[]>; setValue(value: string[]): Promise<void> },
  change: (sites: string[]) => string[],
): Promise<void> {
  await item.setValue([...new Set(change(await item.getValue()))]);
}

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

/** Drive dictionary sync: state the settings page watches (on/off, last sync, error, login needed, file id). */
export const driveSyncStateItem = storage.defineItem<DriveSyncState>('local:driveSyncState', { fallback: DEFAULT_SYNC_STATE });
/** The rule list both sides had after the last successful sync (the base of the three-way merge). */
export const driveSyncBaseItem = storage.defineItem<DictRule[] | null>('local:driveSyncBase', { fallback: null });
/** Google access token. storage.session lives in memory only (Chrome and Firefox 115+), so it never reaches the disk. */
export const driveTokenItem = storage.defineItem<SyncToken | null>('session:driveToken', { fallback: null });
