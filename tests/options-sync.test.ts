import { describe, expect, it } from 'vitest';
import type { DictRule } from '../lib/dictionary';
import { formatSyncTime, mergeForSave, pickSelection, planRemoteChange } from '../lib/options-sync';

const rule = (id: string, ko = '아', updatedAt?: number): DictRule => ({
  id,
  name: id,
  enabled: true,
  matchType: 'host',
  pattern: 'a.com',
  entries: [{ ja: 'あ', ko }],
  ...(updatedAt === undefined ? {} : { updatedAt }),
});
const ids = (rules: DictRule[]) => rules.map((r) => r.id);

describe('planRemoteChange', () => {
  const base = [rule('a', '아', 1)];
  it('ignores a stored list the page already has', () => {
    expect(planRemoteChange(base, [rule('a', '아', 1)], true)).toBe('none');
    expect(planRemoteChange(base, [rule('a', '아', 1)], false)).toBe('none');
  });
  it('reloads when nothing is being edited', () => {
    expect(planRemoteChange(base, [rule('a', '아', 1), rule('b')], false)).toBe('reload');
  });
  it('defers when there are unsaved edits', () => {
    expect(planRemoteChange(base, [rule('a', '이', 2)], true)).toBe('defer');
  });
});

describe('pickSelection', () => {
  it('keeps an existing selection, else falls back to the first', () => {
    expect(pickSelection([rule('a'), rule('b')], 'b')).toBe('b');
    expect(pickSelection([rule('a'), rule('b')], 'x')).toBe('a');
    expect(pickSelection([], 'x')).toBeUndefined();
  });
});

describe('mergeForSave', () => {
  it('returns the local edits when storage is unchanged', () => {
    const base = [rule('a', '아', 1)];
    const res = mergeForSave(base, [rule('a', '이', 1)], [rule('a', '아', 1)], 100);
    expect(res.storedChanged).toBe(false);
    expect(res.rules).toEqual([rule('a', '이', 100)]);
  });
  it('keeps both a local edit and a rule added by sync', () => {
    const base = [rule('a', '아', 1)];
    const res = mergeForSave(base, [rule('a', '이', 1)], [rule('a', '아', 1), rule('b', '비', 5)], 100);
    expect(res.storedChanged).toBe(true);
    expect(ids(res.rules)).toEqual(['a', 'b']);
    expect(res.rules[0]?.entries[0]?.ko).toBe('이');
  });
  it('takes the remote edit of a rule the page did not touch', () => {
    const base = [rule('a', '아', 1), rule('b', '비', 1)];
    const res = mergeForSave(base, [rule('a', '이', 1), rule('b', '비', 1)], [rule('a', '아', 1), rule('b', '삐', 5)], 100);
    expect(res.rules.map((r) => r.entries[0]?.ko)).toEqual(['이', '삐']);
  });
  it('does not resurrect a rule deleted remotely, and keeps a local deletion', () => {
    const base = [rule('a', '아', 1), rule('b', '비', 1)];
    const res = mergeForSave(base, [rule('a', '아', 1)], [rule('b', '비', 1)], 100);
    expect(res.rules).toEqual([]);
  });
  it('resolves a conflicting edit to the newer side', () => {
    const base = [rule('a', '아', 1)];
    const res = mergeForSave(base, [rule('a', '이', 1)], [rule('a', '으', 500)], 100);
    expect(res.rules[0]?.entries[0]?.ko).toBe('으');
  });
});

describe('formatSyncTime', () => {
  const now = Date.UTC(2026, 0, 10, 12);
  it('uses relative words within a day', () => {
    expect(formatSyncTime(now - 10_000, now)).toBe('방금 전');
    expect(formatSyncTime(now - 5 * 60_000, now)).toBe('5분 전');
    expect(formatSyncTime(now - 3 * 3_600_000, now)).toBe('3시간 전');
  });
  it('uses a date after a day', () => {
    expect(formatSyncTime(now - 2 * 86_400_000, now)).toMatch(/2026/);
  });
});
