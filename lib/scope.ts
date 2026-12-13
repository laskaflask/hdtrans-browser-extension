// The scopes the popup offers when the user turns on automatic translation: the current host,
// the current host and its subdomains, and each parent up to the registrable ("root") domain.
// tldts uses the public suffix list, so "co.jp" or a private suffix such as "github.io" is never
// offered as the root by itself.
import { getDomain } from 'tldts';
import { siteKey, type SiteRule } from './sites';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export interface ScopeOption {
  rule: SiteRule;
  label: string;
}

/** Parent hosts between a host and its root, closest first. */
function parentHosts(host: string, root: string): string[] {
  const parents: string[] = [];
  let current = host;
  while (current !== root && current.includes('.')) {
    current = current.slice(current.indexOf('.') + 1);
    if (current === root) break;
    if (current.endsWith(`.${root}`)) parents.push(current);
  }
  return parents;
}

/** The scopes that make sense for an address, narrowest first. */
export function scopeOptions(url: string): ScopeOption[] {
  const host = siteKey(url);
  if (!host) return [];
  const options: ScopeOption[] = [{ rule: { key: host, subdomains: false }, label: '이 호스트만' }];
  // An IP address, a single-label host or a public suffix itself gets no subdomain scope: a
  // "*.co.jp" or "*.github.io" grant would be far broader than the user expects.
  if (IPV4.test(host) || !host.includes('.')) return options;
  const root = getDomain(host, { allowPrivateDomains: true });
  if (!root) return options;

  options.push({ rule: { key: host, subdomains: true }, label: '이 호스트와 하위 도메인' });
  if (root !== host) {
    for (const parent of parentHosts(host, root)) {
      options.push({ rule: { key: parent, subdomains: true }, label: `${parent} 및 하위 도메인` });
    }
    options.push({ rule: { key: root, subdomains: true }, label: `${root}(루트) 및 하위 도메인` });
  }
  return options;
}
