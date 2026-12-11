import { describe, expect, it } from 'vitest';
import type { DictRule } from '../lib/dictionary';
import {
  createSyncEngine,
  DEFAULT_SYNC_STATE,
  SYNC_FILE_NAME,
  type DriveSyncState,
  type SyncDeps,
  type SyncToken,
} from '../lib/drive-sync';

const rule = (id: string, pattern = 'a.com', updatedAt = 1): DictRule => ({
  id,
  name: id,
  enabled: true,
  matchType: 'host',
  pattern,
  entries: [{ ja: 'あ', ko: '아' }],
  updatedAt,
});
const file = (rules: DictRule[]) => JSON.stringify({ schema: 1, updatedAt: 1, dictRules: rules });
const ids = (rules: DictRule[]) => rules.map((r) => r.id);

function setup(opts: { remote?: string; local?: DictRule[]; base?: DictRule[] | null; state?: Partial<DriveSyncState> } = {}) {
  const t = {
    remote: opts.remote as string | undefined,
    local: opts.local ?? [],
    base: opts.base ?? null,
    state: { ...DEFAULT_SYNC_STATE, enabled: true, ...opts.state } as DriveSyncState,
    token: { token: 'T1', expiresAt: 1e12 } as SyncToken | null,
    renewals: [] as (SyncToken | Error)[],
    renewCalls: 0,
    calls: [] as string[],
    writes: 0,
    localWrites: 0,
    fail401: 0,
    onReadRemote: undefined as undefined | (() => void),
  };
  const deps: SyncDeps = {
    drive: {
      async findFile() {
        t.calls.push('find');
        return t.remote === undefined ? undefined : { id: 'F' };
      },
      async readFile(token) {
        t.calls.push(`read:${token}`);
        if (t.fail401 > 0) {
          t.fail401--;
          throw Object.assign(new Error('401'), { status: 401 });
        }
        t.onReadRemote?.();
        return t.remote as string;
      },
      async writeFile(_token, name, content) {
        expect(name).toBe(SYNC_FILE_NAME);
        t.calls.push('write');
        t.writes++;
        t.remote = content;
        return { id: 'F' };
      },
      async deleteFile() {
        t.remote = undefined;
      },
    },
    tokens: {
      get: async () => t.token,
      set: async (v) => void (t.token = v),
      async renew() {
        t.renewCalls++;
        const next = t.renewals.shift();
        if (!next) throw new Error('login_required');
        if (next instanceof Error) throw next;
        return next;
      },
    },
    state: { get: async () => t.state, patch: async (p) => void (t.state = { ...t.state, ...p }) },
    base: { get: async () => t.base, set: async (r) => void (t.base = r) },
    rules: {
      get: async () => t.local,
      set: async (r) => {
        t.localWrites++;
        t.local = r;
      },
    },
    now: () => 1000,
  };
  return { t, engine: createSyncEngine(deps) };
}
const remoteRules = (t: { remote?: string }) => JSON.parse(t.remote as string).dictRules as DictRule[];

describe('drive sync', () => {
  it('first sync with no remote file creates it from local rules', async () => {
    const { t, engine } = setup({ local: [rule('a')] });
    await engine.sync();
    expect(ids(remoteRules(t))).toEqual(['a']);
    expect(t.base).toEqual([rule('a')]);
    expect(t.state.lastSyncAt).toBe(1000);
    expect(t.state.lastError).toBeUndefined();
    expect(t.state.fileId).toBe('F');
    expect(t.localWrites).toBe(0);
  });

  it('remote only: pulls into local without writing Drive', async () => {
    const { t, engine } = setup({ remote: file([rule('r')]), local: [] });
    await engine.sync();
    expect(ids(t.local)).toEqual(['r']);
    expect(t.writes).toBe(0);
    expect(t.base).toEqual([rule('r')]);
  });

  it('both sides changed: merges and writes both', async () => {
    const base = [rule('a')];
    const { t, engine } = setup({ base, local: [rule('a'), rule('l')], remote: file([rule('a'), rule('r')]) });
    await engine.sync();
    expect(ids(t.local).sort()).toEqual(['a', 'l', 'r']);
    expect(ids(remoteRules(t)).sort()).toEqual(['a', 'l', 'r']);
    expect(ids(t.base!).sort()).toEqual(['a', 'l', 'r']);
  });

  it('no change: does not write Drive or local', async () => {
    const same = [rule('a')];
    const { t, engine } = setup({ base: same, local: same, remote: file(same) });
    await engine.sync();
    expect(t.writes).toBe(0);
    expect(t.localWrites).toBe(0);
    expect(t.state.lastSyncAt).toBe(1000);
  });

  it('does nothing and makes no request when disabled', async () => {
    const { t, engine } = setup({ state: { enabled: false } });
    await engine.sync();
    expect(t.calls).toEqual([]);
    expect(t.renewCalls).toBe(0);
  });

  it('failed silent renewal sets needsLogin and stops', async () => {
    const { t, engine } = setup({ local: [rule('a')] });
    t.token = null;
    await engine.sync();
    expect(t.state.needsLogin).toBe(true);
    expect(t.state.lastError).toBeTruthy();
    expect(t.calls).toEqual([]);
    expect(t.renewCalls).toBe(1);
  });

  it('401 drops the token, renews once and retries', async () => {
    const { t, engine } = setup({ remote: file([rule('r')]) });
    t.fail401 = 1;
    t.renewals.push({ token: 'T2', expiresAt: 1e12 });
    await engine.sync();
    expect(t.calls).toContain('read:T2');
    expect(t.token?.token).toBe('T2');
    expect(ids(t.local)).toEqual(['r']);
    expect(t.state.needsLogin).toBe(false);
  });

  it('401 again after renewal gives up with an error', async () => {
    const { t, engine } = setup({ remote: file([rule('r')]) });
    t.fail401 = 5;
    t.renewals.push({ token: 'T2', expiresAt: 1e12 }, { token: 'T3', expiresAt: 1e12 });
    await engine.sync();
    expect(t.renewCalls).toBe(1);
    expect(t.state.lastError).toBeTruthy();
    expect(t.localWrites).toBe(0);
  });

  it.each([['not json'], [JSON.stringify({ schema: 2, dictRules: [] })], [JSON.stringify({ schema: 1, dictRules: 'x' })]])(
    'broken remote %s writes nothing',
    async (remote) => {
      const { t, engine } = setup({ remote, local: [rule('a')] });
      await engine.sync();
      expect(t.writes).toBe(0);
      expect(t.localWrites).toBe(0);
      expect(t.base).toBeNull();
      expect(t.state.lastError).toBeTruthy();
      expect(t.remote).toBe(remote);
    },
  );

  it('local edit during sync is not overwritten; sync runs again', async () => {
    const { t, engine } = setup({ remote: file([rule('r')]), local: [rule('a')] });
    let edited = false;
    t.onReadRemote = () => {
      if (edited) return;
      edited = true;
      t.local = [rule('a'), rule('edit')];
    };
    await engine.sync();
    expect(ids(t.local).sort()).toEqual(['a', 'edit', 'r']);
    expect(ids(remoteRules(t)).sort()).toEqual(['a', 'edit', 'r']);
  });

  it('a call during a run triggers one more run afterwards', async () => {
    const { t, engine } = setup({ local: [rule('a')] });
    const first = engine.sync();
    const second = engine.sync();
    await Promise.all([first, second]);
    expect(t.calls.filter((c) => c === 'write')).toHaveLength(1);
    expect(t.calls.filter((c) => c.startsWith('read'))).toHaveLength(1);
  });

  it('disconnect clears state and optionally deletes the remote file', async () => {
    const { t, engine } = setup({ local: [rule('a')] });
    await engine.sync();
    const res = await engine.disconnect(true);
    expect(res.remoteDeleted).toBe(true);
    expect(t.remote).toBeUndefined();
    expect(t.state.enabled).toBe(false);
    expect(t.state.fileId).toBeUndefined();
    expect(t.token).toBeNull();
    expect(t.base).toBeNull();
  });
});
