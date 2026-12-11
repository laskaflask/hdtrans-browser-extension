// Three-way merge of user dictionary rules for Drive sync.
import { sameRuleContent, type DictRule } from './dictionary';

export interface MergeResult {
  rules: DictRule[];
  localChanged: boolean;
  remoteChanged: boolean;
}

const stamp = (r: DictRule): number => r.updatedAt ?? 0;

/** Newer updatedAt wins; ties go to local. */
function newer(local: DictRule, remote: DictRule): DictRule {
  return stamp(remote) > stamp(local) ? remote : local;
}

function sameList(a: DictRule[], b: DictRule[]): boolean {
  return a.length === b.length && a.every((r, i) => {
      const o = b[i];
      return o !== undefined && r.id === o.id && sameRuleContent(r, o);
    });
}

export function mergeRules(base: DictRule[] | undefined, local: DictRule[], remote: DictRule[]): MergeResult {
  const baseMap = base ? new Map(base.map((r) => [r.id, r])) : undefined;
  const localMap = new Map(local.map((r) => [r.id, r]));
  const remoteMap = new Map(remote.map((r) => [r.id, r]));

  function resolve(id: string): DictRule | undefined {
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    const b = baseMap?.get(id);
    if (l && r) {
      if (sameRuleContent(l, r)) return l;
      if (!b) return newer(l, r);
      if (sameRuleContent(l, b)) return r;
      if (sameRuleContent(r, b)) return l;
      return newer(l, r);
    }
    const only = l ?? r;
    if (!only) return undefined;
    if (!b) return only; // newly added on one side
    return sameRuleContent(only, b) ? undefined : only; // deleted on the other side unless modified here
  }

  const rules: DictRule[] = [];
  for (const rule of local) {
    const merged = resolve(rule.id);
    if (merged) rules.push(merged);
  }
  for (const rule of remote) {
    if (localMap.has(rule.id)) continue;
    const merged = resolve(rule.id);
    if (merged) rules.push(merged);
  }
  return { rules, localChanged: !sameList(rules, local), remoteChanged: !sameList(rules, remote) };
}
