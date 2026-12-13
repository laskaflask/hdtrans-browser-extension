// Rules for automatic translation. A rule is a host and whether it also covers that host's
// subdomains; the browser holds the matching optional host permission. Inside a broader rule one
// host can be turned off on its own: it becomes an exception, which skips translating that host
// but keeps the rule and its permission. Cross-origin frames are allowed one origin at a time,
// as an optional host permission pattern (see originPattern).

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export interface SiteRule {
  /** Lower-case host without a port. */
  key: string;
  /** This rule also covers hosts below the key. */
  subdomains: boolean;
}

/** The rules the user chose and the hosts turned off inside them. */
export interface AutoSites {
  rules: SiteRule[];
  /** Exact hosts that a broader rule covers but that do not translate automatically. */
  exceptions: string[];
}

/** A change to the automatic sites, with the rules whose host permission it no longer needs. */
export interface AutoSitesChange extends AutoSites {
  revoke: SiteRule[];
}

/** A scope whose permission request is still unanswered, and the host it was turned on for. */
export interface PendingScope {
  scope: SiteRule;
  host: string;
}

export function samePending(a: PendingScope, b: PendingScope): boolean {
  return a.host === b.host && sameRule(a.scope, b.scope);
}

/** Older versions stored site keys that always covered their subdomains (an IPv4 address has
 *  none). */
export function normalizeRules(rules: readonly (SiteRule | string)[] | null | undefined): SiteRule[] {
  const byKey = new Map<string, SiteRule>();
  for (const raw of rules ?? []) {
    const rule = typeof raw === 'string' ? { key: raw.toLowerCase(), subdomains: !IPV4.test(raw) } : raw;
    const old = byKey.get(rule.key);
    if (!old || (rule.subdomains && !old.subdomains)) byKey.set(rule.key, rule);
  }
  return [...byKey.values()];
}

/** Optional host permission patterns covering every http(s) frame. Only kept so a broad grant
 *  made by an older version can be recognized; translation never asks for it. */
export const ALL_ORIGINS = ['http://*/*', 'https://*/*'];

/** The http(s) origin of an address, or null for anything the extension cannot ask access for. */
export function originOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/** The optional host permission pattern for one frame origin ("https://embed.example.jp/*").
 *  Browsers' match patterns do not take a port, so a host pattern covers every port of it. */
export function originPattern(origin: string): string | null {
  const parsed = originOf(origin);
  if (!parsed) return null;
  const { protocol, hostname } = new URL(parsed);
  return hostname && !hostname.includes(':') ? `${protocol}//${hostname}/*` : null;
}

/** A frame address without its fragment, so the same frame matches before and after loading. */
export function frameKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.href;
  } catch {
    return url;
  }
}

/** The host an address belongs to, lower case, or null for pages this extension does not ask
 *  site access for (not http(s), or an IPv6 address). Hosts are kept exactly as they are: a
 *  "www." host is a separate scope, not the bare domain. */
export function siteKey(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!host || host.includes(':')) return null;
  return host;
}

/** Host permission patterns for a rule. An exact rule holds only its host; a subdomain rule
 *  holds "*.host", which also matches the bare host. An IPv4 host never has subdomains. */
export function sitePatterns(rule: SiteRule): string[] {
  const host = rule.subdomains && !IPV4.test(rule.key) ? `*.${rule.key}` : rule.key;
  return [`http://${host}/*`, `https://${host}/*`];
}

/** Whether a rule covers a host. */
export function siteCovers(rule: SiteRule, host: string): boolean {
  return host === rule.key || (rule.subdomains && !IPV4.test(rule.key) && host.endsWith(`.${rule.key}`));
}

/** Whether every host one rule covers is covered by another rule too. */
export function ruleWithin(inner: SiteRule, outer: SiteRule): boolean {
  return inner.key === outer.key ? outer.subdomains || !inner.subdomains : siteCovers(outer, inner.key);
}

/** Whether two rules have the same host and scope. */
export function sameRule(a: SiteRule, b: SiteRule): boolean {
  return a.key === b.key && a.subdomains === b.subdomains;
}

/** How narrow a rule is. A longer host wins; at the same host an exact rule is narrower than a
 *  subdomain rule. */
function specificity(rule: SiteRule): number {
  return rule.key.length * 2 + (rule.subdomains ? 0 : 1);
}

/** The rules that cover this address. */
export function matchRules(rules: readonly SiteRule[], url: string): SiteRule[] {
  const host = siteKey(url);
  if (!host) return [];
  return rules.filter((rule) => siteCovers(rule, host));
}

/** The narrowest rule covering a host, if any. */
export function closestRule(rules: readonly SiteRule[], host: string): SiteRule | null {
  let best: SiteRule | null = null;
  for (const rule of rules) {
    if (siteCovers(rule, host) && (!best || specificity(rule) > specificity(best))) best = rule;
  }
  return best;
}

export interface AutoSiteState {
  /** The narrowest chosen rule covering the address. */
  rule: SiteRule;
  /** The address's host is an exception inside that rule. */
  excluded: boolean;
}

/** How automatic translation applies to an address: the narrowest chosen rule, and whether the
 *  host is an exception inside it. A rule chosen at the host itself wins over an exception. */
export function autoSiteState({ rules, exceptions }: AutoSites, url: string): AutoSiteState | null {
  const host = siteKey(url);
  const rule = host ? closestRule(rules, host) : null;
  if (!host || !rule) return null;
  return { rule, excluded: rule.key !== host && exceptions.includes(host) };
}

/** The exceptions that still turn something off: hosts a broader rule covers, each once. */
export function pruneExceptions(rules: readonly SiteRule[], exceptions: readonly string[]): string[] {
  return [...new Set(exceptions)].filter((host) => {
    const rule = closestRule(rules, host);
    return !!rule && rule.key !== host;
  });
}

/** Turns automatic translation on for a host with the scope chosen for it, which covers the
 *  host. The host's exception goes. The scope replaces the rule chosen at its own key and takes
 *  in the rules inside it, so no chosen rule lies inside another and turning one off in the
 *  settings page always stops its hosts; a scope inside a rule already chosen adds nothing. */
export function enableScope(sites: AutoSites, scope: SiteRule, host: string): AutoSitesChange {
  const replaced = sites.rules.filter((rule) => rule.key === scope.key || ruleWithin(rule, scope));
  const kept = sites.rules.filter((rule) => !replaced.includes(rule));
  const rules = kept.some((rule) => ruleWithin(scope, rule)) ? kept : [...kept, scope];
  return {
    rules,
    exceptions: pruneExceptions(rules, sites.exceptions.filter((exception) => exception !== host)),
    // The scope's grant now holds what the rules inside it held.
    revoke: replaced.filter((rule) => !sameRule(rule, scope) && ruleWithin(rule, scope)),
  };
}

/** Turns automatic translation off for one host. The rules chosen at the host go with their
 *  permission; if a broader rule still covers the host, the host becomes an exception so the
 *  rest of that rule keeps translating. */
export function disableHost(sites: AutoSites, host: string): AutoSitesChange {
  const rules = sites.rules.filter((rule) => rule.key !== host);
  return {
    rules,
    exceptions: pruneExceptions(rules, [...sites.exceptions, host]),
    revoke: sites.rules.filter((rule) => rule.key === host),
  };
}

/** Takes chosen rules away with their permission, and the exceptions left inside them. */
export function removeRules(sites: AutoSites, removed: readonly SiteRule[]): AutoSitesChange {
  const rules = sites.rules.filter((rule) => !removed.some((r) => sameRule(r, rule)));
  return { rules, exceptions: pruneExceptions(rules, sites.exceptions), revoke: [...removed] };
}

/** Whether these granted origins are exactly the rule's patterns, not a broader grant that
 *  happens to cover it (such as access to all sites given in the browser's settings). */
export function grantedFor(rule: SiteRule, origins: readonly string[]): boolean {
  return sitePatterns(rule).every((pattern) => origins.includes(pattern));
}
