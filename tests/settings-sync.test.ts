import { describe, expect, it } from 'vitest';
import { migrateSettings, resolveSettings, type KeyValueArea } from '../lib/settings-sync';

function area(initial: Record<string, unknown> = {}): KeyValueArea & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: async (key) => data[key],
    set: async (key, value) => void (data[key] = value),
    remove: async (key) => void delete data[key],
  };
}

const OLD = { speech: 'soft', bilingual: true };
const OTHER = { speech: 'strict', bilingual: false };

describe('migrateSettings', () => {
  it('copies local settings to sync and clears local', async () => {
    const local = area({ settings: OLD });
    const sync = area();
    await migrateSettings(local, sync);
    expect(sync.data.settings).toEqual(OLD);
    expect('settings' in local.data).toBe(false);
  });

  it('leaves sync-only settings alone', async () => {
    const local = area();
    const sync = area({ settings: OTHER });
    await migrateSettings(local, sync);
    expect(sync.data.settings).toEqual(OTHER);
  });

  it('keeps the sync value when both exist and clears local', async () => {
    const local = area({ settings: OLD });
    const sync = area({ settings: OTHER });
    await migrateSettings(local, sync);
    expect(sync.data.settings).toEqual(OTHER);
    expect('settings' in local.data).toBe(false);
  });

  it('does nothing when neither exists', async () => {
    const local = area();
    const sync = area();
    await migrateSettings(local, sync);
    expect(local.data).toEqual({});
    expect(sync.data).toEqual({});
  });

  it('gives the same result when run twice', async () => {
    const local = area({ settings: OLD });
    const sync = area();
    await migrateSettings(local, sync);
    await migrateSettings(local, sync);
    expect(sync.data.settings).toEqual(OLD);
    expect(local.data).toEqual({});
  });
});

describe('resolveSettings', () => {
  const defaults = { speech: 'strict', bilingual: false };

  it('prefers sync, then the unmigrated local value, then defaults', () => {
    expect(resolveSettings(defaults, { speech: 'soft' }, { bilingual: true })).toEqual({ speech: 'soft', bilingual: false });
    expect(resolveSettings(defaults, null, { bilingual: true })).toEqual({ speech: 'strict', bilingual: true });
    expect(resolveSettings(defaults, undefined, undefined)).toEqual(defaults);
  });

  it('does not mutate its inputs or the defaults', () => {
    const synced = { speech: 'soft' };
    resolveSettings(defaults, synced, null);
    expect(defaults).toEqual({ speech: 'strict', bilingual: false });
    expect(synced).toEqual({ speech: 'soft' });
  });
});
