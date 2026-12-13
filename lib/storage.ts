import { browser, storage } from '#imports';
import type { DictRule } from './dictionary';
import { DEFAULT_SYNC_STATE, type DriveSyncState, type SyncToken } from './drive-sync';
import {
  ALL_ORIGINS,
  normalizeRules,
  sitePatterns,
  type AutoSites,
  type AutoSitesChange,
  type PendingScope,
  type SiteRule,
} from './sites';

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

/** Rules for automatic translation (see lib/sites.ts). Only counts while the browser still
 *  holds the rule's host permission; the user can take it back in the browser. */
export const autoSitesItem = storage.defineItem<SiteRule[]>('local:autoSites', {
  fallback: [],
  version: 2,
  migrations: { 2: (old: unknown) => normalizeRules(old as (SiteRule | string)[] | null) },
});

/** Hosts turned off one by one inside a broader rule. They stay inside the rule's host
 *  permission; the extension only skips translating them. */
export const autoSiteExceptionsItem = storage.defineItem<string[]>('local:autoSiteExceptions', { fallback: [] });

/** Scopes whose permission request is still unanswered. The prompt can close the popup, so the
 *  background applies a scope when the browser grants exactly its permission. */
export const pendingSitesItem = storage.defineItem<PendingScope[]>('local:pendingAutoSites', {
  fallback: [],
  version: 2,
  // Older versions waited for site keys, each turned on from its own host.
  migrations: {
    2: (old: unknown) => normalizeRules(old as string[] | null).map((scope) => ({ scope, host: scope.key })),
  },
});

/** Frame origin patterns the user allowed so cross-origin embeds translate, such as
 *  "https://platform.twitter.com/*". Kept so the options page can show and revoke them. */
export const frameOriginsItem = storage.defineItem<string[]>('local:frameOrigins', { fallback: [] });

/** Changes a list of frame origin patterns, keeping each one once. */
export async function updateList(
  item: { getValue(): Promise<string[]>; setValue(value: string[]): Promise<void> },
  change: (items: string[]) => string[],
): Promise<void> {
  await item.setValue([...new Set(change(await item.getValue()))]);
}

/** Changes the unanswered scope requests. */
export async function updatePending(change: (pending: PendingScope[]) => PendingScope[]): Promise<void> {
  await pendingSitesItem.setValue(change(await pendingSitesItem.getValue()));
}

/** The chosen rules and the hosts turned off inside them. */
export async function getAutoSites(): Promise<AutoSites> {
  const [rules, exceptions] = await Promise.all([autoSitesItem.getValue(), autoSiteExceptionsItem.getValue()]);
  return { rules, exceptions };
}

/** Saves the rules and exceptions. Each goes through its item, not storage.setItems: the item
 *  waits for its migration and records the item's version with the first value it stores, so
 *  no page later migrates the value again over a newer write. */
export async function saveAutoSites({ rules, exceptions }: AutoSites): Promise<void> {
  await Promise.all([autoSitesItem.setValue(rules), autoSiteExceptionsItem.setValue(exceptions)]);
}

/** Saves a change and gives back the host permissions it no longer needs. With access to all
 *  sites granted there is nothing per site to give back. */
export async function applyAutoSitesChange({ revoke, ...sites }: AutoSitesChange): Promise<void> {
  await saveAutoSites(sites);
  if (!revoke.length || (await browser.permissions.contains({ origins: ALL_ORIGINS }).catch(() => false))) return;
  for (const rule of revoke) await browser.permissions.remove({ origins: sitePatterns(rule) }).catch(() => false);
}

/** Drive dictionary sync: state the settings page watches (on/off, last sync, error, login needed, file id). */
export const driveSyncStateItem = storage.defineItem<DriveSyncState>('local:driveSyncState', { fallback: DEFAULT_SYNC_STATE });
/** The rule list both sides had after the last successful sync (the base of the three-way merge). */
export const driveSyncBaseItem = storage.defineItem<DictRule[] | null>('local:driveSyncBase', { fallback: null });
/** Google access token. storage.session lives in memory only (Chrome and Firefox 115+), so it never reaches the disk. */
export const driveTokenItem = storage.defineItem<SyncToken | null>('session:driveToken', { fallback: null });
