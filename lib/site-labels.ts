// Short Korean labels for site rules, kept apart from lib/scope.ts so pages that only list
// rules (the settings page) do not load the public suffix list.
import type { SiteRule } from './sites';

/** A rule as a short label for the settings page. */
export function ruleLabel(rule: SiteRule): string {
  return rule.subdomains ? `${rule.key} (하위 도메인 포함)` : rule.key;
}

/** A rule as a short scope label for the popup. */
export function scopeLabel(rule: SiteRule): string {
  return rule.subdomains ? `${rule.key} 및 하위 도메인` : `${rule.key}만`;
}
