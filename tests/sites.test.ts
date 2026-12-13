import { describe, expect, it } from 'vitest';
import {
  autoSiteState,
  closestRule,
  disableHost,
  enableScope,
  frameKey,
  grantedFor,
  normalizeRules,
  originOf,
  originPattern,
  pruneExceptions,
  removeRules,
  ruleWithin,
  siteCovers,
  siteKey,
  sitePatterns,
  type AutoSites,
  type SiteRule,
} from '../lib/sites';

const site = (key: string, subdomains = true): SiteRule => ({ key, subdomains });
const host = (key: string): SiteRule => ({ key, subdomains: false });

describe('siteKey', () => {
  it('is the lower-case host, with www kept as its own host', () => {
    expect(siteKey('https://www.Example.co.jp/a?b#c')).toBe('www.example.co.jp');
    expect(siteKey('http://blog.example.co.jp:8080/')).toBe('blog.example.co.jp');
    expect(siteKey('https://example.co.jp/')).toBe('example.co.jp');
  });

  it('is null for pages that get no site access', () => {
    expect(siteKey('chrome://extensions')).toBeNull();
    expect(siteKey('file:///tmp/a.html')).toBeNull();
    expect(siteKey('http://[::1]/')).toBeNull();
    expect(siteKey('')).toBeNull();
    expect(siteKey(undefined as unknown as string)).toBeNull();
  });
});

describe('normalizeRules', () => {
  it('turns old site keys into subdomain rules', () => {
    expect(normalizeRules(['example.com', 'Blog.Example.com'])).toEqual([
      site('example.com'),
      site('blog.example.com'),
    ]);
  });

  it('gives an old IPv4 key no subdomains', () => {
    expect(normalizeRules(['192.168.0.1'])).toEqual([host('192.168.0.1')]);
  });

  it('keeps one rule per host', () => {
    expect(normalizeRules([host('example.com'), site('example.com')])).toEqual([site('example.com')]);
  });
});

describe('sitePatterns', () => {
  it('covers a host and its subdomains only when asked', () => {
    expect(sitePatterns(site('example.co.jp'))).toEqual(['http://*.example.co.jp/*', 'https://*.example.co.jp/*']);
    expect(sitePatterns(host('www.example.co.jp'))).toEqual(['http://www.example.co.jp/*', 'https://www.example.co.jp/*']);
  });

  it('covers an IPv4 address only as it is', () => {
    expect(sitePatterns(site('192.168.0.1'))).toEqual(['http://192.168.0.1/*', 'https://192.168.0.1/*']);
  });
});

describe('siteCovers', () => {
  it('matches the host itself and, only for a subdomain rule, its children', () => {
    expect(siteCovers(site('example.com'), 'example.com')).toBe(true);
    expect(siteCovers(site('example.com'), 'www.example.com')).toBe(true);
    expect(siteCovers(site('example.com'), 'a.www.example.com')).toBe(true);
    expect(siteCovers(host('www.example.com'), 'www.example.com')).toBe(true);
    expect(siteCovers(host('www.example.com'), 'a.www.example.com')).toBe(false);
  });

  it('does not match a parent, a sibling or a look-alike', () => {
    expect(siteCovers(site('example.com'), 'example.co.jp')).toBe(false);
    expect(siteCovers(site('example.com'), 'other.example.com.evil.test')).toBe(false);
    expect(siteCovers(site('blog.example.com'), 'example.com')).toBe(false);
  });
});

describe('ruleWithin', () => {
  it('is true when the outer rule covers every host of the inner one', () => {
    expect(ruleWithin(host('www.example.com'), site('example.com'))).toBe(true);
    expect(ruleWithin(site('blog.example.com'), site('example.com'))).toBe(true);
    expect(ruleWithin(host('example.com'), site('example.com'))).toBe(true);
    expect(ruleWithin(site('example.com'), site('example.com'))).toBe(true);
  });

  it('is false for a broader inner rule or a sibling', () => {
    expect(ruleWithin(site('example.com'), host('example.com'))).toBe(false);
    expect(ruleWithin(site('example.com'), site('blog.example.com'))).toBe(false);
    expect(ruleWithin(host('a.example.com'), host('example.com'))).toBe(false);
    expect(ruleWithin(site('blog.example.com'), site('news.example.com'))).toBe(false);
  });
});

describe('closestRule', () => {
  it('prefers the closest host, then the exact rule', () => {
    const rules = [site('example.com'), host('www.example.com'), site('blog.example.com')];
    expect(closestRule(rules, 'www.example.com')).toEqual(host('www.example.com'));
    expect(closestRule(rules, 'a.www.example.com')).toEqual(site('example.com'));
    expect(closestRule(rules, 'a.blog.example.com')).toEqual(site('blog.example.com'));
    expect(closestRule([host('example.com'), site('example.com')], 'example.com')).toEqual(host('example.com'));
    expect(closestRule([], 'example.com')).toBeNull();
  });
});

describe('autoSiteState', () => {
  const sites = (rules: SiteRule[], exceptions: string[] = []): AutoSites => ({ rules, exceptions });

  it('turns off only the exact host of an exception', () => {
    const under = sites([site('example.com')], ['www.example.com']);
    expect(autoSiteState(under, 'https://www.example.com/')).toEqual({ rule: site('example.com'), excluded: true });
    expect(autoSiteState(under, 'https://a.www.example.com/')).toEqual({ rule: site('example.com'), excluded: false });
    expect(autoSiteState(under, 'https://example.com/')).toEqual({ rule: site('example.com'), excluded: false });
  });

  it('lets a rule chosen at the host itself win over an exception', () => {
    expect(
      autoSiteState(sites([site('example.com'), host('www.example.com')], ['www.example.com']), 'https://www.example.com/'),
    ).toEqual({ rule: host('www.example.com'), excluded: false });
  });

  it('needs a chosen rule at all', () => {
    expect(autoSiteState(sites([], ['example.com']), 'https://example.com/')).toBeNull();
    expect(autoSiteState(sites([site('example.com')]), 'about:blank')).toBeNull();
  });
});

describe('pruneExceptions', () => {
  it('keeps each host a broader rule covers, once', () => {
    expect(
      pruneExceptions([site('example.com')], ['www.example.com', 'other.com', 'www.example.com', 'example.com']),
    ).toEqual(['www.example.com']);
    expect(pruneExceptions([site('example.com'), site('blog.example.com')], ['blog.example.com'])).toEqual([]);
    expect(pruneExceptions([site('example.com'), site('blog.example.com')], ['a.blog.example.com'])).toEqual([
      'a.blog.example.com',
    ]);
    expect(pruneExceptions([], ['www.example.com'])).toEqual([]);
  });
});

describe('enableScope', () => {
  it('turns an excluded host back on without a rule of its own', () => {
    const excluded: AutoSites = { rules: [site('example.com')], exceptions: ['www.example.com', 'blog.example.com'] };
    // Choosing the scope that already covers the host, or one inside it, only takes the exception away.
    for (const scope of [site('example.com'), site('www.example.com'), host('www.example.com')]) {
      expect(enableScope(excluded, scope, 'www.example.com')).toEqual({
        rules: [site('example.com')],
        exceptions: ['blog.example.com'],
        revoke: [],
      });
    }
  });

  it('turns the host on when a broader scope takes in the rule it was excluded from', () => {
    const excluded: AutoSites = {
      rules: [site('e2e.example.jp')],
      exceptions: ['sub.e2e.example.jp', 'www.e2e.example.jp'],
    };
    expect(enableScope(excluded, site('example.jp'), 'sub.e2e.example.jp')).toEqual({
      rules: [site('example.jp')],
      exceptions: ['www.e2e.example.jp'],
      revoke: [site('e2e.example.jp')],
    });
  });

  it('replaces the rule chosen at the same key and keeps others', () => {
    expect(
      enableScope({ rules: [host('example.com'), site('other.com')], exceptions: [] }, site('example.com'), 'www.example.com'),
    ).toEqual({ rules: [site('other.com'), site('example.com')], exceptions: [], revoke: [host('example.com')] });
  });

  it('gives the same result when applied twice (popup and background may both apply it)', () => {
    const start: AutoSites = { rules: [site('blog.example.com')], exceptions: ['a.blog.example.com'] };
    const once = enableScope(start, site('example.com'), 'a.blog.example.com');
    const twice = enableScope(once, site('example.com'), 'a.blog.example.com');
    expect({ rules: twice.rules, exceptions: twice.exceptions }).toEqual({
      rules: once.rules,
      exceptions: once.exceptions,
    });
    expect(twice.revoke).toEqual([]);
  });
});

describe('disableHost', () => {
  it('excludes a host a broader rule covers, keeping the rule and its permission', () => {
    expect(disableHost({ rules: [site('example.com')], exceptions: [] }, 'www.example.com')).toEqual({
      rules: [site('example.com')],
      exceptions: ['www.example.com'],
      revoke: [],
    });
  });

  it('drops the rule chosen at the host with its permission', () => {
    expect(disableHost({ rules: [site('www.example.com')], exceptions: [] }, 'www.example.com')).toEqual({
      rules: [],
      exceptions: [],
      revoke: [site('www.example.com')],
    });
    expect(
      disableHost({ rules: [site('example.com'), host('www.example.com')], exceptions: [] }, 'www.example.com'),
    ).toEqual({ rules: [site('example.com')], exceptions: ['www.example.com'], revoke: [host('www.example.com')] });
  });
});

describe('removeRules', () => {
  it('takes the exceptions inside a removed rule with it', () => {
    expect(
      removeRules({ rules: [site('example.com'), site('other.com')], exceptions: ['www.example.com', 'a.other.com'] }, [
        site('example.com'),
      ]),
    ).toEqual({ rules: [site('other.com')], exceptions: ['a.other.com'], revoke: [site('example.com')] });
  });
});

describe('grantedFor', () => {
  it('is true only for exactly the rule patterns', () => {
    expect(grantedFor(site('example.com'), ['http://*.example.com/*', 'https://*.example.com/*'])).toBe(true);
    expect(grantedFor(host('www.example.com'), ['http://www.example.com/*', 'https://www.example.com/*'])).toBe(true);
    expect(grantedFor(site('example.com'), ['https://*.example.com/*'])).toBe(false);
    expect(grantedFor(host('www.example.com'), ['http://*.example.com/*', 'https://*.example.com/*'])).toBe(false);
    expect(grantedFor(site('example.com'), ['http://*/*', 'https://*/*'])).toBe(false);
  });
});

describe('originOf / originPattern', () => {
  it('is the origin of an http(s) address', () => {
    expect(originOf('https://Platform.Twitter.com:443/embed?x=1')).toBe('https://platform.twitter.com');
    expect(originOf('http://localhost:8080/frame')).toBe('http://localhost:8080');
  });

  it('is null for what the extension cannot ask access for', () => {
    expect(originOf('about:blank')).toBeNull();
    expect(originOf('data:text/html,hi')).toBeNull();
    expect(originOf('file:///tmp/a.html')).toBeNull();
    expect(originOf('not a url')).toBeNull();
  });

  it('makes a host permission pattern for one origin only', () => {
    expect(originPattern('https://embed.example.jp')).toBe('https://embed.example.jp/*');
    // Match patterns have no port; the host pattern covers every port of the host.
    expect(originPattern('http://localhost:8080')).toBe('http://localhost/*');
    expect(originPattern('about:blank')).toBeNull();
  });
});

describe('frameKey', () => {
  it('drops the fragment so a frame matches before and after loading', () => {
    expect(frameKey('https://embed.example.jp/a?x=1#top')).toBe('https://embed.example.jp/a?x=1');
    expect(frameKey('not a url')).toBe('not a url');
  });
});
