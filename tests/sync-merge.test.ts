import { describe, expect, it } from 'vitest';
import { stampUpdated, type DictRule } from '../lib/dictionary';
import { mergeRules } from '../lib/sync-merge';

const rule = (id: string, pattern = 'a.com', updatedAt?: number): DictRule => ({
  id,
  name: id,
  enabled: true,
  matchType: 'host',
  pattern,
  entries: [{ ja: 'あ', ko: '아' }],
  ...(updatedAt === undefined ? {} : { updatedAt }),
});
const ids = (rules: DictRule[]) => rules.map((r) => r.id);

describe('mergeRules without base', () => {
  it('unions, local order first then remote-only', () => {
    const res = mergeRules(undefined, [rule('b'), rule('a')], [rule('c'), rule('a')]);
    expect(ids(res.rules)).toEqual(['b', 'a', 'c']);
    expect(res.localChanged).toBe(true);
    expect(res.remoteChanged).toBe(true);
  });
  it('picks newer updatedAt, local on tie', () => {
    expect(mergeRules(undefined, [rule('a', 'L', 1)], [rule('a', 'R', 2)]).rules[0]?.pattern).toBe('R');
    expect(mergeRules(undefined, [rule('a', 'L', 2)], [rule('a', 'R', 1)]).rules[0]?.pattern).toBe('L');
    expect(mergeRules(undefined, [rule('a', 'L')], [rule('a', 'R')]).rules[0]?.pattern).toBe('L');
  });
});

describe('mergeRules with base', () => {
  const base = [rule('a', 'base', 1)];
  it('takes remote when only remote changed, local when only local changed', () => {
    const r1 = mergeRules(base, [rule('a', 'base', 1)], [rule('a', 'R', 2)]);
    expect(r1.rules[0]?.pattern).toBe('R');
    expect(r1.localChanged).toBe(true);
    expect(r1.remoteChanged).toBe(false);
    const r2 = mergeRules(base, [rule('a', 'L', 2)], [rule('a', 'base', 1)]);
    expect(r2.rules[0]?.pattern).toBe('L');
    expect(r2.localChanged).toBe(false);
    expect(r2.remoteChanged).toBe(true);
  });
  it('resolves double changes by updatedAt, local on tie', () => {
    expect(mergeRules(base, [rule('a', 'L', 3)], [rule('a', 'R', 5)]).rules[0]?.pattern).toBe('R');
    expect(mergeRules(base, [rule('a', 'L', 5)], [rule('a', 'R', 3)]).rules[0]?.pattern).toBe('L');
    expect(mergeRules(base, [rule('a', 'L', 4)], [rule('a', 'R', 4)]).rules[0]?.pattern).toBe('L');
  });
  it('keeps rules added on one side', () => {
    const res = mergeRules(base, [rule('a', 'base', 1), rule('l')], [rule('a', 'base', 1), rule('r')]);
    expect(ids(res.rules)).toEqual(['a', 'l', 'r']);
  });
  it('deletes when the other side is unchanged', () => {
    const res = mergeRules(base, [], [rule('a', 'base', 9)]);
    expect(res.rules).toEqual([]);
    expect(res.localChanged).toBe(false);
    expect(res.remoteChanged).toBe(true);
    expect(mergeRules(base, [rule('a', 'base')], []).rules).toEqual([]);
  });
  it('keeps a modification over a deletion', () => {
    expect(ids(mergeRules(base, [], [rule('a', 'R', 2)]).rules)).toEqual(['a']);
    expect(ids(mergeRules(base, [rule('a', 'L', 2)], []).rules)).toEqual(['a']);
  });
  it('deletes when both sides deleted', () => {
    const res = mergeRules(base, [], []);
    expect(res.rules).toEqual([]);
    expect(res.localChanged).toBe(false);
    expect(res.remoteChanged).toBe(false);
  });
  it('reports order differences as changes', () => {
    const b = [rule('a'), rule('b')];
    const res = mergeRules(b, [rule('b'), rule('a')], [rule('a'), rule('b')]);
    expect(ids(res.rules)).toEqual(['b', 'a']);
    expect(res.localChanged).toBe(false);
    expect(res.remoteChanged).toBe(true);
  });
});

describe('stampUpdated', () => {
  it('stamps only new or changed rules', () => {
    const saved = [rule('a', 'x', 1), rule('b', 'y', 1)];
    const current = [rule('a', 'x', 1), rule('b', 'changed', 1), rule('c', 'z')];
    const out = stampUpdated(saved, current, 100);
    expect(out.map((r) => r.updatedAt)).toEqual([1, 100, 100]);
  });
});
