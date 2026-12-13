// Runs the built extension in real browsers: translates page.html, restores it, and saves a user
// dictionary with a bad row on the options page. Chrome is driven over CDP, Firefox over WebDriver
// BiDi, both with puppeteer-core and a locally installed browser.
//
//   npm run build:all && node tests/e2e/run.mjs [chrome] [firefox]
//
// CHROMIUM, FIREFOX: browser executables (default: found on PATH and in the usual install folders).
// E2E_OUT: a folder to save a screenshot of each translated page in.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const HOST = 'e2e.example.jp';
const SUB_HOST = 'sub.e2e.example.jp';
const WWW_HOST = 'www.e2e.example.jp';
const ROOT = 'example.jp';
const FRAME_HOST = 'embed.example.jp';
const FIREFOX_UUID = '5f0e7d2c-1a3b-4c5d-8e9f-0a1b2c3d4e5f';
// Good row first, then a row with an unknown POS: the engine skips only the bad row.
const DICTIONARY = [
  { ja: '東京', ko: '도오쿄오', pos: 'name' },
  { ja: '空', ko: '하늘님', pos: 'zzz' },
];

const EXPECTED = {
  inline: '유키 씨는 마도구를 썼다.',
  link: '자세하게는 이쪽을 봐 주세요.',
  ruby: '유키 씨는 [희롱하도록 ]마도구를 썼다.',
  letters: '이것은, 그런 스토리다.',
  dict: '도오쿄오의 하늘은 푸르다.',
  code: '今日は',
  alt: '아름다운 꽃',
  same: '내 이미지',
  frame: '내 이미지',
  optout: '秘密の文章',
  docoptout: '内緒の話',
};

function findExecutable(env, names, folders) {
  if (process.env[env]) return process.env[env];
  const dirs = [...(process.env.PATH ?? '').split(path.delimiter), ...folders];
  for (const dir of dirs) {
    for (const name of names) {
      const file = path.join(dir, name);
      if (fs.existsSync(file)) return file;
    }
  }
  throw new Error(`${env}: no ${names[0]} found; set ${env} to the browser executable`);
}

function chromiumPath() {
  // The Chromium that Playwright installs (preinstalled in Claude Code cloud sessions).
  const pw = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
  const folders = fs.existsSync(pw)
    ? fs.readdirSync(pw).filter((d) => /^chromium-\d+$/.test(d)).map((d) => path.join(pw, d, 'chrome-linux64'))
    : [];
  folders.push('/Applications/Chromium.app/Contents/MacOS', '/Applications/Google Chrome.app/Contents/MacOS');
  return findExecutable('CHROMIUM', ['chromium', 'chromium-browser', 'chrome', 'Chromium', 'Google Chrome'], folders);
}

function firefoxPath() {
  return findExecutable('FIREFOX', ['firefox'], ['/opt/firefox', '/Applications/Firefox.app/Contents/MacOS']);
}

/** A copy of the build that may open the test host (browser automation cannot grant activeTab).
 *  `pages` are made reachable from the test host, for browsers that cannot be sent to them.
 *  `frame` adds the embed host too: without it the iframe's origin has no permission.
 *  `subdomains` grants the site patterns the popup would have requested for automatic
 *  translation of the host and its subdomains. */
function extensionCopy(build, { pages = [], frame = true, subdomains = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hdtrans-e2e-'));
  fs.cpSync(build, dir, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  manifest.host_permissions = [
    ...(manifest.host_permissions ?? []),
    `http://${HOST}/*`,
    ...(subdomains
      ? [
          `http://*.${HOST}/*`,
          `https://*.${HOST}/*`,
          `http://*.${ROOT}/*`,
          `https://*.${ROOT}/*`,
        ]
      : []),
    ...(frame ? [`http://${FRAME_HOST}/*`] : []),
  ];
  if (pages.length) {
    manifest.web_accessible_resources = [
      ...(manifest.web_accessible_resources ?? []),
      { resources: pages, matches: [`http://${HOST}/*`] },
    ];
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
  return { dir, manifest };
}

/** Launches the browser with the extension; returns it with a way to open extension pages. */
const browsers = {
  async chrome(_url, options) {
    const { dir } = extensionCopy(path.join(root, '.output/chrome-mv3'), options);
    const browser = await puppeteer.launch({
      browser: 'chrome', executablePath: chromiumPath(), headless: true, enableExtensions: [dir],
      // Chromium has no sandbox for root (containers, CI).
      args: [
        `--host-resolver-rules=MAP ${HOST} 127.0.0.1, MAP ${SUB_HOST} 127.0.0.1, MAP ${WWW_HOST} 127.0.0.1, MAP ${FRAME_HOST} 127.0.0.1`,
        ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
      ],
    });
    const worker = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith('chrome-extension://'));
    const id = new URL(worker.url()).host;
    const openPage = async (file) => {
      const page = await browser.newPage();
      await page.goto(`chrome-extension://${id}/${file}`);
      return page;
    };
    return { browser, openPage };
  },

  async firefox(url, options) {
    const pages = ['popup.html', 'options.html'];
    const { dir, manifest } = extensionCopy(path.join(root, '.output/firefox-mv3'), { ...options, pages });
    const browser = await puppeteer.launch({
      browser: 'firefox', executablePath: firefoxPath(), headless: true,
      // Newer Firefox runs scripts in moz-extension:// pages only with system access.
      args: ['--remote-allow-system-access'],
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
      extraPrefsFirefox: {
        'extensions.webextensions.uuids': JSON.stringify({ [manifest.browser_specific_settings.gecko.id]: FIREFOX_UUID }),
        'network.dns.localDomains': `${HOST},${SUB_HOST},${WWW_HOST},${FRAME_HOST}`,
        'extensions.originControls.grantByDefault': true,
      },
    });
    await browser.installExtension(dir);
    // BiDi refuses to navigate to moz-extension:// pages, so the test page links to them.
    const openPage = async (file) => {
      const page = await browser.newPage();
      await page.goto(url);
      const to = `moz-extension://${FIREFOX_UUID}/${file}`;
      await page.evaluate((to) => { location.href = to; }, to);
      // Puppeteer reports no navigation into an extension page, so its arrival is polled.
      await until(page, (to) => location.href === to && document.readyState === 'complete', to, `${file} to open`);
      return page;
    };
    return { browser, openPage };
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls `fn` in the page until it is true. Unlike page.waitForFunction, this follows the page
 *  into extension pages that Firefox navigated to without Puppeteer noticing. */
async function until(page, fn, arg, what, ms = 30_000) {
  for (const end = Date.now() + ms; !(await page.evaluate(fn, arg).catch(() => false)); await sleep(100)) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
  }
}

async function run(name, url, { frame = true } = {}) {
  const { browser, openPage } = await browsers[name](url, { frame });
  const errors = [];
  const watch = (page, label) => {
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message ?? e}`));
    page.on('console', (msg) => msg.type() === 'error' && errors.push(`${label}: ${msg.text()}`));
  };
  try {
    // An extension page stands in for the background: it has the same extension APIs.
    const control = await openPage('popup.html');
    watch(control, 'popup');
    await control.evaluate((entries) => (globalThis.browser ?? chrome).storage.local.set({
      dictRules: [{ id: 'e2e', name: 'e2e', enabled: true, matchType: 'all', pattern: '', entries }],
    }), DICTIONARY);

    const page = await browser.newPage();
    watch(page, 'page');
    await page.goto(url);
    const send = (type) => control.evaluate(async (type, host) => {
      const api = globalThis.browser ?? chrome;
      const [tab] = await api.tabs.query({ url: `http://${host}/*` });
      await api.scripting.executeScript({ target: { tabId: tab.id }, files: ['/content-scripts/translator.js'] });
      return api.tabs.sendMessage(tab.id, { type }, { frameId: 0 });
    }, type, HOST);
    const read = async () => {
      const values = await page.evaluate(() => {
        const values = Object.fromEntries([...document.querySelectorAll('[id]')].map((e) => [e.id, e.textContent]));
        // Ruby text marked off with brackets, to see which node took the translation.
        values.ruby = [...document.querySelector('#ruby').childNodes]
          .map((n) => (n.nodeName === 'RUBY' ? `[${n.textContent}]` : n.textContent)).join('');
        values.alt = document.querySelector('#img').alt;
        delete values.img;
        // The iframe elements are read through their frames below.
        delete values['frame-same'];
        delete values.frame;
        delete values['frame-optout'];
        delete values['frame-docoptout'];
        return values;
      });
      const same = page.frames().find((f) => f.url().includes('/embed-same.html'));
      values.same = await same.evaluate(() => document.querySelector('#same').textContent);
      const frame = page.frames().find((f) => f.url().includes('/embed.html'));
      values.frame = await frame.evaluate(() => document.querySelector('#embed').textContent);
      const optout = page.frames().find((f) => f.url().includes('/embed-optout.html'));
      values.optout = await optout.evaluate(() => document.querySelector('#optout').textContent);
      const docoptout = page.frames().find((f) => f.url().includes('/embed-docoptout.html'));
      values.docoptout = await docoptout.evaluate(() => document.querySelector('#docoptout').textContent);
      return values;
    };

    const original = await read();
    await send('translate-page');
    for (let i = 0; (await send('get-state')).state !== 'translated'; i++) {
      if (i === 300) throw new Error('the page was not translated in 30 s');
      await sleep(100);
    }
    const translated = await read();
    if (process.env.E2E_OUT) {
      fs.mkdirSync(process.env.E2E_OUT, { recursive: true });
      await page.screenshot({ path: path.join(process.env.E2E_OUT, `${name}.png`) });
    }
    // An embed whose origin has no permission is announced on the page, not only in the menu.
    if (!frame) {
      await until(page, () => !!document.querySelector('hdtrans-embed-notice'), undefined, 'the embed notice');
      assert.match(
        await page.evaluate(() => document.querySelector('hdtrans-embed-notice')?.shadowRoot?.textContent ?? ''),
        /권한이 없어 번역하지 못했습니다/,
      );
    } else {
      assert.equal(await page.evaluate(() => !!document.querySelector('hdtrans-embed-notice')), false, 'no notice when every embed is readable');
    }
    const { mark, frame: frameText, optout, docoptout, ...pageText } = translated;
    const { mark: _mark, frame: _frame, optout: _optout, docoptout: _docoptout, ...pageExpected } = EXPECTED;
    assert.deepEqual(pageText, pageExpected);
    // Page text holding the boundary mark is translated line by line and keeps the mark.
    assert.match(mark, /^[^぀-ヿ一-鿿]*‖[^぀-ヿ一-鿿]*$/u);
    assert.match(mark, /[가-힣]/);
    // An iframe the page marked translate="no" stays as it is, even when its origin is readable.
    assert.equal(optout, EXPECTED.optout, 'a translate="no" iframe is not translated');
    // So does a frame whose own document carries translate="no".
    assert.equal(docoptout, EXPECTED.docoptout, 'a frame whose document opts out is not translated');
    assert.equal(
      frameText,
      frame ? EXPECTED.frame : original.frame,
      frame ? 'the permitted iframe is translated' : 'without its origin permission the iframe stays original',
    );
    // The page still reports the cross-origin frame, so the popup and menu can offer its permission.
    const state = await send('get-state');
    const frameOrigin = `http://${FRAME_HOST}:${new URL(url).port}`;
    assert.equal(state.state, 'translated');
    assert.ok(state.frameOrigins?.includes(frameOrigin), `frameOrigins includes ${frameOrigin}: ${state.frameOrigins}`);
    // The popup checks permissions with a host pattern, which has no port; that must match the
    // frame origin the page reported, or it would keep offering a permission it already has.
    const framePattern = `http://${FRAME_HOST}/*`;
    const held = await control.evaluate(
      async (pattern) => (globalThis.browser ?? chrome).permissions.contains({ origins: [pattern] }),
      framePattern,
    );
    assert.equal(held, frame, `permission ${framePattern} granted: ${held}`);

    await send('restore-page');
    await sleep(300);
    assert.deepEqual(await read(), original, 'restore brings back the original text');
    assert.equal(await page.evaluate(() => !!document.querySelector('hdtrans-embed-notice')), false, 'restore removes the embed notice');

    // Saving the dictionary reports the row the engine could not read.
    const options = await openPage('options.html');
    watch(options, 'options');
    await until(options, () => {
      const save = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '저장');
      save?.click();
      return !!save;
    }, undefined, 'the save button');
    await until(options, () => document.body.innerText.includes('저장했습니다'), undefined, 'the dictionary to be saved');
    assert.match(await options.evaluate(() => document.body.innerText), /2번째 행: unknown POS "zzz"/);
    // Sections are ordered by importance (settings, dictionaries, site access) and explain least privilege.
    assert.deepEqual(
      await options.evaluate(() => [...document.querySelectorAll('h2')].map((h) => h.textContent.trim())),
      ['번역 설정', '사용자 사전', '사전 동기화 (Google Drive)', '사이트 접근 권한'],
    );
    assert.match(await options.evaluate(() => document.body.innerText), /최소 권한 원칙/);
    assert.match(await options.evaluate(() => document.body.innerText), /모든 페이지 접근 허용/);

    assert.deepEqual(errors, [], 'no errors in the page or extension pages');
  } finally {
    await browser.close();
  }
}

/** Runs automatic-translation scope and exclusion flows in a real browser:
 *  - a chosen parent rule covers a subdomain, and turning the subdomain off excludes just that
 *    host while the parent rule keeps translating; the options page removes the exclusion;
 *  - with no rule, choosing the root scope on www requests and stores the root rule, turning
 *    www off excludes only www (the old www normalization is gone), and the root stays on;
 *  - turning www back on with the root scope only removes the exclusion, with no second rule. */
async function runAutoSites(name, url) {
  const { browser, openPage } = await browsers[name](url, { frame: false, subdomains: true });
  const errors = [];
  const watch = (page, label) => {
    page.on('pageerror', (e) => errors.push(`${label}: ${e.message ?? e}`));
    page.on('console', (msg) => msg.type() === 'error' && errors.push(`${label}: ${msg.text()}`));
  };
  const port = new URL(url).port;
  const autoUrl = (host) => `http://${host}:${port}/auto.html`;
  const siteRule = { key: HOST, subdomains: true };
  const rootRule = { key: ROOT, subdomains: true };
  try {
    // An extension page stands in for the background: it has the same extension APIs.
    const control = await openPage('popup.html');
    watch(control, 'popup');
    const storage = (key) =>
      control.evaluate(async (key) => (await (globalThis.browser ?? chrome).storage.local.get(key))[key], key);
    const seed = (sites, exceptions = []) =>
      control.evaluate(async (sites, exceptions) => {
        const api = globalThis.browser ?? chrome;
        await api.storage.local.set({ autoSites: sites, autoSiteExceptions: exceptions });
      }, sites, exceptions);
    const tabFor = (host) =>
      control.evaluate(async (host) => {
        const api = globalThis.browser ?? chrome;
        const [tab] = await api.tabs.query({ url: `http://${host}/*` });
        return tab;
      }, host);
    const translated = (page) =>
      until(page, () => document.querySelector('#auto')?.textContent === '내 이미지', undefined, 'the page to translate automatically');
    // The popup redraws once a switch change is saved; until then the old note stays.
    const switched = (popup, on, note) =>
      until(
        popup,
        ([on, note]) =>
          document.querySelector('.auto input[type=checkbox]')?.checked === on &&
          (document.querySelector('.auto .muted')?.textContent ?? '').includes(note),
        [on, note],
        `the switch to turn ${on ? 'on' : 'off'}`,
      );
    const original = async (page) => {
      await sleep(1500);
      assert.equal(await page.evaluate(() => document.querySelector('#auto')?.textContent), '私のイメージ', 'the page stays original');
    };

    // 1. A chosen parent rule covers the subdomain. Turning the subdomain off excludes just that host.
    await seed([siteRule]);
    const sub = await browser.newPage();
    watch(sub, 'subdomain');
    await sub.goto(autoUrl(SUB_HOST));
    await translated(sub);

    const subTab = await tabFor(SUB_HOST);
    assert.ok(subTab?.id, 'the subdomain tab exists');
    const subPopup = await openPage(`popup.html?tabId=${subTab.id}`);
    watch(subPopup, 'popup (subdomain)');
    await until(subPopup, () => !!document.querySelector('.auto input[type=checkbox]'), undefined, 'the subdomain switch');
    assert.equal(await subPopup.evaluate(() => document.querySelector('.auto input[type=checkbox]').checked), true);
    const subNote = await subPopup.evaluate(() => document.querySelector('.auto .muted')?.textContent ?? '');
    assert.match(subNote, /e2e\.example\.jp 및 하위 도메인/, 'the note names the chosen parent scope');
    assert.match(subNote, /끄면 sub\.e2e\.example\.jp만 제외/, 'the note says the switch turns off only this host');

    await subPopup.click('.auto .switch');
    await switched(subPopup, false, '제외되어');
    assert.deepEqual(await storage('autoSites'), [siteRule], 'turning off a subdomain keeps its parent rule');
    assert.deepEqual(await storage('autoSiteExceptions'), [SUB_HOST], 'the subdomain is excluded on its own');
    await sub.reload({ waitUntil: 'domcontentloaded' });
    await original(sub);

    // The root site keeps translating automatically.
    const parent = await browser.newPage();
    watch(parent, 'parent');
    await parent.goto(autoUrl(HOST));
    await translated(parent);

    // The options page shows the subdomain exclusion and removes it without touching the root.
    const options = await openPage('options.html');
    watch(options, 'options (auto)');
    await until(
      options,
      (sub) => document.body.innerText.includes(sub) && document.body.innerText.includes('자동 번역 제외'),
      SUB_HOST,
      'the subdomain exclusion row',
    );
    await options.evaluate((sub) => {
      const row = [...document.querySelectorAll('.row')].find((r) => r.textContent.includes(sub));
      row.querySelector('button').click();
    }, SUB_HOST);
    await until(control, async () => {
      const api = globalThis.browser ?? chrome;
      const { autoSiteExceptions } = await api.storage.local.get('autoSiteExceptions');
      return autoSiteExceptions.length === 0;
    }, undefined, 'the subdomain exclusion to be removed');
    assert.deepEqual(await storage('autoSites'), [siteRule], 'removing an exclusion keeps its parent rule');
    await sub.reload({ waitUntil: 'domcontentloaded' });
    await translated(sub);

    // 2. With no rule, www offers the root scope and stores it when chosen.
    await seed([]);
    const www = await browser.newPage();
    watch(www, 'www');
    await www.goto(autoUrl(WWW_HOST));
    await original(www);

    const wwwTab = await tabFor(WWW_HOST);
    assert.ok(wwwTab?.id, 'the www tab exists');
    const wwwPopup = await openPage(`popup.html?tabId=${wwwTab.id}`);
    watch(wwwPopup, 'popup (www)');
    await until(wwwPopup, () => !!document.querySelector('.auto .scope select'), undefined, 'the scope picker');
    assert.equal(await wwwPopup.evaluate(() => document.querySelector('.auto input[type=checkbox]').checked), false);
    const scopes = await wwwPopup.evaluate(() =>
      [...document.querySelectorAll('.auto .scope option')].map((option) => option.textContent.trim()),
    );
    assert.ok(scopes.includes('이 호스트만'), `www offers the exact host: ${scopes}`);
    assert.ok(scopes.includes('이 호스트와 하위 도메인'), `www offers its subdomains: ${scopes}`);
    const rootScope = scopes.findIndex((label) => label.includes(`${ROOT}(루트)`));
    assert.ok(rootScope >= 0, `www offers the root domain: ${scopes}`);

    await wwwPopup.select('.auto .scope select', String(rootScope));
    await wwwPopup.click('.auto .switch');
    await switched(wwwPopup, true, '자동 번역 범위');
    assert.deepEqual(await storage('autoSites'), [rootRule], 'the chosen root scope is stored');
    await translated(www);

    // Turning www off now excludes only www: the root rule and the root page stay automatic.
    await wwwPopup.click('.auto .switch');
    await switched(wwwPopup, false, '제외되어');
    assert.deepEqual(await storage('autoSites'), [rootRule], 'turning www off keeps the root rule');
    assert.deepEqual(await storage('autoSiteExceptions'), [WWW_HOST], 'www is excluded on its own');
    await www.reload({ waitUntil: 'domcontentloaded' });
    await original(www);

    await parent.goto(autoUrl(HOST));
    await translated(parent);

    // Turning www back on offers the root scope that covers it, and only removes the exclusion:
    // no second rule for www that the settings page would list (and could not turn off alone).
    assert.match(
      await wwwPopup.evaluate(() => document.querySelector('.auto .scope select').selectedOptions[0].textContent),
      /example\.jp\(루트\)/,
      'the covering root scope is selected',
    );
    await wwwPopup.click('.auto .switch');
    await switched(wwwPopup, true, '자동 번역 범위');
    assert.deepEqual(await storage('autoSites'), [rootRule], 'turning www back on adds no rule of its own');
    assert.deepEqual(await storage('autoSiteExceptions'), [], 'turning www back on removes its exclusion');
    await www.reload({ waitUntil: 'domcontentloaded' });
    await translated(www);

    assert.deepEqual(errors, [], 'no errors in the automatic-translation pages');
  } finally {
    await browser.close();
  }
}

const names = process.argv.slice(2);
for (const name of names) if (!browsers[name]) throw new Error(`unknown browser: ${name} (chrome, firefox)`);
const html = fs.readFileSync(path.join(import.meta.dirname, 'page.html'), 'utf8');
const sameHtml = '<!doctype html><html lang="ja"><head><meta charset="utf-8"></head><body><p id="same">私のイメージ</p></body></html>';
const embedHtml = '<!doctype html><html lang="ja"><head><meta charset="utf-8"></head><body><p id="embed">私のイメージ</p></body></html>';
const optoutHtml = '<!doctype html><html lang="ja"><head><meta charset="utf-8"></head><body><p id="optout">秘密の文章</p></body></html>';
const docoptoutHtml = '<!doctype html><html lang="ja" translate="no"><head><meta charset="utf-8"></head><body><p id="docoptout">内緒の話</p></body></html>';
const autoHtml = '<!doctype html><html lang="ja"><head><meta charset="utf-8"></head><body><p id="auto">私のイメージ</p></body></html>';
const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (req.url === '/embed-same.html') return res.end(sameHtml);
  if (req.url === '/embed.html') return res.end(embedHtml);
  if (req.url === '/embed-optout.html') return res.end(optoutHtml);
  if (req.url === '/embed-docoptout.html') return res.end(docoptoutHtml);
  if (req.url === '/auto.html') return res.end(autoHtml);
  // The frame's real origin, with the server's port, so the page can point at it directly.
  res.end(html.replaceAll('__FRAME_ORIGIN__', `http://${FRAME_HOST}:${server.address().port}`));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://${HOST}:${server.address().port}/`;
let failed = false;
for (const name of names.length ? names : Object.keys(browsers)) {
  // With the embed origin allowed the frame translates; without it the frame stays original,
  // which is what the popup's "allow embeds" row offers to fix.
  for (const frame of [true, false]) {
    const label = `${name} (${frame ? 'embed origin allowed' : 'embed origin not allowed'})`;
    try {
      await run(name, url, { frame });
      console.log(`✓ ${label}`);
    } catch (e) {
      failed = true;
      console.error(`✗ ${label}\n${e.stack ?? e}`);
    }
  }
  const label = `${name} (subdomain exclusion)`;
  try {
    await runAutoSites(name, url);
    console.log(`✓ ${label}`);
  } catch (e) {
    failed = true;
    console.error(`✗ ${label}\n${e.stack ?? e}`);
  }
}
server.close();
process.exitCode = failed ? 1 : 0;
