// Dictionary sync with Google Drive: the engine. It knows nothing about the browser; the Drive
// client, token, state and rule storage come in through SyncDeps (wired in drive-sync-runtime.ts)
// so tests can fake them.
import type { DictRule } from './dictionary';
import { mergeRules } from './sync-merge';

export const SYNC_FILE_NAME = 'hdtrans-sync.json';
export const SYNC_SCHEMA = 1;
/** One sync that keeps seeing the user edit the dictionary stops after this many rounds and asks for another run. */
const MAX_ROUNDS = 3;

export interface SyncToken {
  token: string;
  /** Epoch ms. */
  expiresAt: number;
}

export interface DriveSyncState {
  enabled: boolean;
  /** Epoch ms of the last sync that finished without error. */
  lastSyncAt?: number;
  /** Message of the last failed sync; cleared by a successful one. */
  lastError?: string;
  /** The silent token renewal failed: the user has to log in again from the settings page. */
  needsLogin: boolean;
  /** Drive id of the sync file, once known. */
  fileId?: string;
}

export const DEFAULT_SYNC_STATE: DriveSyncState = { enabled: false, needsLogin: false };

export interface DriveClient {
  findFile(token: string, name: string): Promise<{ id: string } | undefined>;
  readFile(token: string, id: string): Promise<string>;
  writeFile(token: string, name: string, content: string, id?: string): Promise<{ id: string }>;
  deleteFile(token: string, id: string): Promise<void>;
  revokeToken?(token: string): Promise<void>;
}

export interface SyncDeps {
  drive: DriveClient;
  tokens: {
    get(): Promise<SyncToken | null>;
    set(token: SyncToken | null): Promise<void>;
    /** Silent renewal (no window). Rejects when Google needs the user. */
    renew(): Promise<SyncToken>;
  };
  state: { get(): Promise<DriveSyncState>; patch(patch: Partial<DriveSyncState>): Promise<void> };
  /** The rule list as of the last successful sync; null before the first one. */
  base: { get(): Promise<DictRule[] | null>; set(rules: DictRule[] | null): Promise<void> };
  rules: { get(): Promise<DictRule[]>; set(rules: DictRule[]): Promise<void> };
  now(): number;
}

export class NeedLoginError extends Error {
  constructor(cause?: unknown) {
    super(`Google 로그인이 필요합니다.${cause ? ` (${String(cause)})` : ''}`);
  }
}

/** The remote file is not something this version understands; nothing is written. */
export class RemoteFormatError extends Error {}

const status = (error: unknown): number | undefined =>
  typeof error === 'object' && error && 'status' in error ? Number((error as { status: unknown }).status) : undefined;

export function parseRemote(text: string): DictRule[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new RemoteFormatError('Drive의 동기화 파일이 깨져 있습니다.');
  }
  const obj = data as { schema?: unknown; dictRules?: unknown } | null;
  if (!obj || typeof obj !== 'object' || obj.schema !== SYNC_SCHEMA) {
    throw new RemoteFormatError('Drive의 동기화 파일 형식을 알 수 없습니다. 확장 프로그램을 업데이트하세요.');
  }
  const rules = obj.dictRules;
  if (!Array.isArray(rules) || rules.some((r) => !r || typeof r !== 'object' || typeof r.id !== 'string' || !Array.isArray(r.entries))) {
    throw new RemoteFormatError('Drive의 동기화 파일 내용이 올바르지 않습니다.');
  }
  return rules as DictRule[];
}

export function serializeRemote(rules: DictRule[], now: number): string {
  return JSON.stringify({ schema: SYNC_SCHEMA, updatedAt: now, dictRules: rules });
}

export function createSyncEngine(deps: SyncDeps) {
  async function validToken(): Promise<SyncToken> {
    const cached = await deps.tokens.get();
    if (cached && cached.expiresAt > deps.now()) return cached;
    return renewToken();
  }

  async function renewToken(): Promise<SyncToken> {
    let fresh: SyncToken;
    try {
      fresh = await deps.tokens.renew();
    } catch (error) {
      await deps.tokens.set(null);
      throw new NeedLoginError(error);
    }
    await deps.tokens.set(fresh);
    return fresh;
  }

  /** Runs fn with a token; a 401 drops the token and tries once more with a silently renewed one. */
  async function withToken<T>(fn: (token: string) => Promise<T>): Promise<T> {
    try {
      return await fn((await validToken()).token);
    } catch (error) {
      if (status(error) !== 401) throw error;
    }
    await deps.tokens.set(null);
    return fn((await renewToken()).token);
  }

  type Round = 'done' | 'again';

  async function round(token: string): Promise<Round> {
    const local = await deps.rules.get();
    const base = await deps.base.get();
    const state = await deps.state.get();

    // Find and read the remote file. A cached id that no longer exists (deleted elsewhere) is looked up again.
    let fileId = state.fileId;
    let remoteText: string | undefined;
    if (fileId) {
      try {
        remoteText = await deps.drive.readFile(token, fileId);
      } catch (error) {
        if (status(error) !== 404) throw error;
        fileId = undefined;
      }
    }
    if (!fileId) {
      fileId = (await deps.drive.findFile(token, SYNC_FILE_NAME))?.id;
      if (fileId) remoteText = await deps.drive.readFile(token, fileId);
    }
    const exists = remoteText !== undefined;
    const remote = remoteText === undefined ? [] : parseRemote(remoteText);

    // No file, or a file with no local base (written by another device): merge without a base.
    const merged = mergeRules(exists ? (base ?? undefined) : undefined, local, remote);

    if (!exists || merged.remoteChanged) {
      const written = await deps.drive.writeFile(
        token,
        SYNC_FILE_NAME,
        serializeRemote(merged.rules, deps.now()),
        fileId,
      ).catch(async (error) => {
        if (fileId && status(error) === 404) return deps.drive.writeFile(token, SYNC_FILE_NAME, serializeRemote(merged.rules, deps.now()));
        throw error;
      });
      fileId = written.id;
    }
    if (fileId !== state.fileId) await deps.state.patch({ fileId });

    // The user may have edited the dictionary while this ran. Never overwrite that.
    const nowLocal = await deps.rules.get();
    const localMoved = JSON.stringify(nowLocal) !== JSON.stringify(local);
    if (merged.localChanged) {
      if (localMoved) return 'again';
      await deps.rules.set(merged.rules);
    }
    await deps.base.set(merged.rules);
    await deps.state.patch({ lastSyncAt: deps.now(), lastError: undefined, needsLogin: false });
    return localMoved ? 'again' : 'done';
  }

  async function syncOnce(): Promise<void> {
    if (!(await deps.state.get()).enabled) return;
    try {
      for (let i = 0; i < MAX_ROUNDS; i++) {
        const result = await withToken(round);
        if (result === 'done') return;
      }
      // Still being edited: try again shortly.
      rerun = true;
    } catch (error) {
      if (!(await deps.state.get()).enabled) return;
      await deps.state.patch({
        lastError: error instanceof Error ? error.message : String(error),
        needsLogin: error instanceof NeedLoginError,
      });
    }
  }

  let running: Promise<void> | undefined;
  let rerun = false;

  /** Syncs now. A call during a run makes it run once more afterwards; both callers wait for that. */
  function sync(): Promise<void> {
    if (running) {
      rerun = true;
      return running;
    }
    let loops = 0;
    running = (async () => {
      do {
        rerun = false;
        await syncOnce();
      } while (rerun && ++loops < 5);
    })().finally(() => {
      running = undefined;
    });
    return running;
  }

  /** Turns sync on (a token from an interactive login is already stored) and syncs. */
  async function enable(): Promise<void> {
    await deps.state.patch({ enabled: true, needsLogin: false, lastError: undefined });
    await sync();
  }

  /** Turns sync off and forgets the token, base and file id. Returns an error text if the remote file could not be deleted. */
  async function disconnect(deleteRemote: boolean): Promise<{ remoteDeleted: boolean; error?: string }> {
    await deps.state.patch({ enabled: false });
    await running;
    let result: { remoteDeleted: boolean; error?: string } = { remoteDeleted: false };
    if (deleteRemote) {
      try {
        await withToken(async (token) => {
          const id = (await deps.state.get()).fileId ?? (await deps.drive.findFile(token, SYNC_FILE_NAME))?.id;
          if (id) await deps.drive.deleteFile(token, id);
        });
        result = { remoteDeleted: true };
      } catch (error) {
        result = { remoteDeleted: false, error: error instanceof Error ? error.message : String(error) };
      }
    }
    const token = await deps.tokens.get();
    if (token && deps.drive.revokeToken) await deps.drive.revokeToken(token.token).catch(() => {});
    await deps.tokens.set(null);
    await deps.base.set(null);
    await deps.state.patch({ enabled: false, fileId: undefined, lastError: undefined, needsLogin: false, lastSyncAt: undefined });
    return result;
  }

  return { sync, enable, disconnect };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
