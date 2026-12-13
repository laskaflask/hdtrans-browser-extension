import { describe, expect, it } from 'vitest';
import { scopeOptions } from '../lib/scope';
import type { SiteRule } from '../lib/sites';

const keys = (url: string): string[] => scopeOptions(url).map((option) => `${option.rule.key}:${option.rule.subdomains}`);
const rules = (url: string): SiteRule[] => scopeOptions(url).map((option) => option.rule);

describe('scopeOptions', () => {
  it('offers the host, its subdomains and the registrable root without a public suffix', () => {
    expect(keys('https://www.example.co.jp/')).toEqual([
      'www.example.co.jp:false',
      'www.example.co.jp:true',
      'example.co.jp:true',
    ]);
    expect(keys('https://a.blog.example.com/')).toEqual([
      'a.blog.example.com:false',
      'a.blog.example.com:true',
      'blog.example.com:true',
      'example.com:true',
    ]);
  });

  it('does not repeat the root when the host is already the registrable domain', () => {
    expect(rules('https://example.com/')).toEqual([
      { key: 'example.com', subdomains: false },
      { key: 'example.com', subdomains: true },
    ]);
  });

  it('keeps a private suffix as part of the root', () => {
    expect(keys('https://www.user.github.io/')).toEqual([
      'www.user.github.io:false',
      'www.user.github.io:true',
      'user.github.io:true',
    ]);
  });

  it('offers only the exact host for IP addresses, single-label hosts and pages without a site', () => {
    expect(rules('http://192.168.0.1/')).toEqual([{ key: '192.168.0.1', subdomains: false }]);
    expect(rules('http://localhost:8080/')).toEqual([{ key: 'localhost', subdomains: false }]);
    expect(rules('chrome://extensions')).toEqual([]);
  });

  it('does not offer a subdomain grant for a public suffix itself', () => {
    expect(rules('https://co.jp/')).toEqual([{ key: 'co.jp', subdomains: false }]);
    expect(rules('https://github.io/')).toEqual([{ key: 'github.io', subdomains: false }]);
  });
});
