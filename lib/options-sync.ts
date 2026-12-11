// Pure decisions for the settings page when sync changes the stored data under an open page.
import { sameRuleContent, stampUpdated, type DictRule } from './dictionary';
import { mergeRules } from './sync-merge';

export function sameRuleList(a: DictRule[], b: DictRule[]): boolean {
  return a.length === b.length && a.every((r, i) => {
      const o = b[i];
      return o !== undefined && r.id === o.id && sameRuleContent(r, o);
    });
}

/** What the page does when the stored dictionary changes:
 *  none = it is what the page already has, reload = no unsaved edits so show it,
 *  defer = unsaved edits exist, keep them and merge on save. */
export type RemoteAction = 'none' | 'reload' | 'defer';

export function planRemoteChange(base: DictRule[], stored: DictRule[], dirty: boolean): RemoteAction {
  if (sameRuleList(base, stored)) return 'none';
  return dirty ? 'defer' : 'reload';
}

/** Keeps the selected rule if it still exists, else the first one. */
export function pickSelection(rules: DictRule[], selectedId: string | undefined): string | undefined {
  return rules.some((r) => r.id === selectedId) ? selectedId : rules[0]?.id;
}

export interface SaveMerge {
  rules: DictRule[];
  /** The stored list had changed since the page last read or saved it. */
  storedChanged: boolean;
}

/** base = the list last read or saved by the page, local = the edited list, stored = the latest in storage.
 *  Local edits are stamped first so a merge conflict on one rule goes to the newer side. */
export function mergeForSave(base: DictRule[], local: DictRule[], stored: DictRule[], now: number = Date.now()): SaveMerge {
  const stamped = stampUpdated(base, local, now);
  const storedChanged = !sameRuleList(base, stored);
  if (!storedChanged) return { rules: stamped, storedChanged };
  return { rules: mergeRules(base, stamped, stored).rules, storedChanged };
}

/** "방금 전", "5분 전", "3시간 전", else the date. */
export function formatSyncTime(at: number, now: number = Date.now()): string {
  const diff = now - at;
  if (diff < 60_000) return '방금 전';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}분 전`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}시간 전`;
  return new Date(at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}
