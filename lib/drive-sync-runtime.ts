// Connects the sync engine (drive-sync.ts) to the browser: Drive client, storage and alarms.
import * as drive from './drive';
import { createSyncEngine, type SyncEngine } from './drive-sync';
import type { DriveDisconnectResponse, UiRequest } from './messages';
import { dictRulesItem, driveSyncBaseItem, driveSyncStateItem, driveTokenItem } from './storage';

export const SYNC_ALARM = 'drive-sync';
export const SYNC_DEBOUNCE_ALARM = 'drive-sync-debounce';
const PERIOD_MINUTES = 30;
const DEBOUNCE_MINUTES = 0.5;

/** The engine's own last write to the dictionary, so its watch event does not schedule another sync. */
let selfWrite: string | undefined;

export function createRuntimeEngine(): SyncEngine {
  return createSyncEngine({
    drive,
    tokens: {
      get: () => driveTokenItem.getValue(),
      set: (token) => driveTokenItem.setValue(token),
      renew: () => drive.getAccessToken({ interactive: false }),
    },
    state: {
      get: () => driveSyncStateItem.getValue(),
      patch: async (patch) => driveSyncStateItem.setValue({ ...(await driveSyncStateItem.getValue()), ...patch }),
    },
    base: { get: () => driveSyncBaseItem.getValue(), set: (rules) => driveSyncBaseItem.setValue(rules) },
    rules: {
      get: () => dictRulesItem.getValue(),
      set: (rules) => {
        selfWrite = JSON.stringify(rules);
        return dictRulesItem.setValue(rules);
      },
    },
    now: () => Date.now(),
  });
}

/** Background: makes sure the periodic alarm exists while sync is on (alarms may be lost on a browser restart). */
export async function ensureAlarms(): Promise<void> {
  if (!(await driveSyncStateItem.getValue()).enabled) return;
  if (!(await browser.alarms.get(SYNC_ALARM))) browser.alarms.create(SYNC_ALARM, { periodInMinutes: PERIOD_MINUTES });
}

export async function clearAlarms(): Promise<void> {
  await browser.alarms.clear(SYNC_ALARM);
  await browser.alarms.clear(SYNC_DEBOUNCE_ALARM);
}

/** Background: the dictionary changed. Re-creating the alarm restarts the wait, which is the debounce. */
export async function onDictionaryChanged(rules: unknown[]): Promise<void> {
  if (JSON.stringify(rules) === selfWrite) return;
  if (!(await driveSyncStateItem.getValue()).enabled) return;
  browser.alarms.create(SYNC_DEBOUNCE_ALARM, { delayInMinutes: DEBOUNCE_MINUTES });
}

/** Settings page: asks Google for a login (needs the user's click), stores the token, and starts sync. */
export async function connectDrive(): Promise<void> {
  const token = await drive.getAccessToken({ interactive: true });
  await driveTokenItem.setValue(token);
  try {
    await browser.runtime.sendMessage({ type: 'ui-drive-enable' } satisfies UiRequest);
  } catch (e) {
    await driveTokenItem.setValue(null); // do not keep a token for a sync that did not start
    throw e;
  }
}

/** Settings page: sync now (the page also reads/watches driveSyncStateItem). */
export function syncDriveNow(): Promise<void> {
  return browser.runtime.sendMessage({ type: 'ui-drive-sync-now' } satisfies UiRequest);
}

export function disconnectDrive(deleteRemote: boolean): Promise<DriveDisconnectResponse> {
  return browser.runtime.sendMessage({ type: 'ui-drive-disconnect', deleteRemote } satisfies UiRequest);
}
