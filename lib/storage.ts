import { storage } from '#imports';
import type { DictRule } from './dictionary';
import { DEFAULT_SYNC_STATE, type DriveSyncState, type SyncToken } from './drive-sync';

// Settings live in lib/settings-storage.ts. Content scripts import them from there so they do
// not load the session item below (storage.session is not available to content scripts).
export {
  DEFAULT_SETTINGS,
  getSettings,
  migrateLegacySettings,
  settingsItem,
  type Settings,
  type Speech,
} from './settings-storage';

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

/** Drive dictionary sync: state the settings page watches (on/off, last sync, error, login needed, file id). */
export const driveSyncStateItem = storage.defineItem<DriveSyncState>('local:driveSyncState', { fallback: DEFAULT_SYNC_STATE });
/** The rule list both sides had after the last successful sync (the base of the three-way merge). */
export const driveSyncBaseItem = storage.defineItem<DictRule[] | null>('local:driveSyncBase', { fallback: null });
/** Google access token. storage.session lives in memory only (Chrome and Firefox 115+), so it never reaches the disk. */
export const driveTokenItem = storage.defineItem<SyncToken | null>('session:driveToken', { fallback: null });
