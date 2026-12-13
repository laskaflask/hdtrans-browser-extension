import '@/assets/base.css';
import './style.css';
import { h } from '@/lib/dom';
import { matchingRules, MATCH_TYPE_LABELS } from '@/lib/dictionary';
import type { ContentStatus, UiRequest } from '@/lib/messages';
import { scopeOptions } from '@/lib/scope';
import { scopeLabel } from '@/lib/site-labels';
import {
  autoSiteState,
  disableHost,
  enableScope,
  matchRules,
  originPattern,
  removeRules,
  samePending,
  sameRule,
  siteKey,
  sitePatterns,
  type PendingScope,
  type SiteRule,
} from '@/lib/sites';
import {
  applyAutoSitesChange,
  dictRulesItem,
  getAutoSites,
  getSettings,
  settingsItem,
  updatePending,
} from '@/lib/storage';

const app = document.getElementById('app')!;
/** When the embed notice opens the popup as a tab, it names the tab to act on. */
const tabParam = Number(new URLSearchParams(location.search).get('tabId'));

async function activeTab() {
  if (tabParam) return browser.tabs.get(tabParam).catch(() => undefined);
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab;
}

/** Frame origin patterns this page includes but the extension may not read yet. */
async function missingFrameOrigins(status: ContentStatus): Promise<string[]> {
  const patterns = (status.frameOrigins ?? [])
    .map((origin) => originPattern(origin))
    .filter((pattern): pattern is string => !!pattern);
  const missing: string[] = [];
  for (const pattern of patterns) {
    if (!(await browser.permissions.contains({ origins: [pattern] }))) missing.push(pattern);
  }
  return missing;
}

function originHost(pattern: string): string {
  try {
    return new URL(pattern.replace(/\*$/, '')).host;
  } catch {
    return pattern;
  }
}

async function pageStatus(tabId: number): Promise<ContentStatus> {
  try {
    return (await browser.tabs.sendMessage(tabId, { type: 'get-state' }, { frameId: 0 })) ?? { state: 'original', done: 0, total: 0 };
  } catch {
    return { state: 'original', done: 0, total: 0 };
  }
}

async function act(tabId: number, action: 'translate-page' | 'restore-page'): Promise<ContentStatus> {
  return browser.runtime.sendMessage({ type: 'ui-translate-tab', tabId, action } satisfies UiRequest);
}

function openOptions(params = ''): void {
  void browser.tabs.create({ url: browser.runtime.getURL(`/options.html${params}`) });
  window.close();
}

interface AutoCover {
  /** The narrowest chosen rule covering this page, which may be a parent domain of its own. */
  rule: SiteRule;
  /** A narrower exclusion keeps this page from translating automatically. */
  excluded: boolean;
  /** The browser still grants the chosen rule's host permission. */
  permitted: boolean;
}

/** How automatic translation applies to this address, with the browser's current permission. */
async function autoCoverFor(url: string): Promise<AutoCover | null> {
  const state = autoSiteState(await getAutoSites(), url);
  if (!state) return null;
  const permitted = await browser.permissions.contains({ origins: sitePatterns(state.rule) });
  return { ...state, permitted };
}

/** Turns the whole site off: every chosen rule covering this address, parents too. This is the
 *  explicit option next to the switch, which only turns this host off. */
async function stopAutoSites(url: string): Promise<void> {
  const sites = await getAutoSites();
  await applyAutoSitesChange(removeRules(sites, matchRules(sites.rules, url)));
}

async function render(): Promise<void> {
  // Firefox for Android shows the popup as a full page: it gets a touch layout that fills the screen.
  const { os } = await browser.runtime.getPlatformInfo();
  document.documentElement.classList.toggle('mobile', os === 'android');
  const tab = await activeTab();
  const tabId = tab?.id;
  let status: ContentStatus = tabId ? await pageStatus(tabId) : { state: 'original', done: 0, total: 0 };
  const url = tab?.url || status.url || '';
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {}
  const rules = matchingRules(await dictRulesItem.getValue(), url);
  const settings = await getSettings();
  const site = siteKey(url);
  const scopes = site ? scopeOptions(url) : [];
  let cover = site ? await autoCoverFor(url) : null;
  let autoRule = cover && cover.permitted && !cover.excluded ? cover.rule : null;
  const coveringRule = cover?.rule;
  let scope: SiteRule | undefined =
    coveringRule && scopes.some((option) => sameRule(option.rule, coveringRule))
      ? coveringRule
      : (scopes.find((option) => option.rule.key === site && option.rule.subdomains)?.rule ?? scopes[0]?.rule);
  let missingFrames: string[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;

  /** Recomputes which of the page's cross-origin frames still need their own permission. */
  const refreshFrames = async (): Promise<void> => {
    missingFrames = tabId && status.state !== 'original' ? await missingFrameOrigins(status) : [];
  };

  const draw = (): void => {
    const busy = status.state === 'translating';
    const pct = status.total ? Math.round((status.done / status.total) * 100) : 0;
    app.replaceChildren(
      h('header', {}, h('h1', {}, 'hdTrans 일본어 → 한국어'), h('span', { class: 'muted' }, host)),
      h(
        'div',
        { class: 'actions' },
        h(
          'button',
          {
            class: 'primary',
            disabled: !tabId || status.state !== 'original',
            onclick: async () => {
              // activeTab covers this page only. Cross-origin embeds ask for their own origin below.
              status = await act(tabId!, 'translate-page');
              await refreshFrames();
              draw();
              poll();
            },
          },
          busy ? '번역 중…' : status.state === 'translated' ? '번역됨' : '페이지 번역',
        ),
        h(
          'button',
          {
            disabled: !tabId || status.state === 'original',
            onclick: async () => {
              status = await act(tabId!, 'restore-page');
              await refreshFrames();
              draw();
            },
          },
          '원래대로',
        ),
      ),
      busy ? h('div', { class: 'progress' }, h('div', { style: `width:${pct}%` })) : '',
      status.error ? h('div', { class: 'error' }, status.error) : '',
      status.userDictWarning ? h('div', { class: 'warn' }, `사용자 사전 오류\n${status.userDictWarning}`) : '',
      missingFrames.length
        ? h(
            'div',
            { class: 'embeds' },
            h(
              'div',
              { class: 'muted' },
              `권한이 없는 임베드 ${missingFrames.length}개: ${missingFrames.map(originHost).join(', ')}`,
            ),
            h(
              'button',
              {
                onclick: async () => {
                  // The browser takes a permission request only straight from this click.
                  const request = browser.permissions.request({ origins: [...missingFrames] }).catch(() => false);
                  if (!(await request)) return;
                  // The prompt may close this popup; the background also translates on onAdded.
                  await browser.runtime
                    .sendMessage({ type: 'ui-translate-frames', tabId: tabId! } satisfies UiRequest)
                    .catch(() => []);
                  status = await pageStatus(tabId!);
                  await refreshFrames();
                  if (tabParam && !missingFrames.length) {
                    await browser.tabs.update(tabParam, { active: true }).catch(() => {});
                    window.close();
                    return;
                  }
                  draw();
                  poll();
                },
              },
              '임베드 번역 허용',
            ),
          )
        : '',
      h(
        'label',
        { class: 'switch' },
        h('input', {
          type: 'checkbox',
          role: 'switch',
          checked: settings.bilingual,
          // A translated page redraws itself when the setting changes.
          onchange: async (e: Event) => {
            settings.bilingual = (e.target as HTMLInputElement).checked;
            await settingsItem.setValue(settings);
            if (!tabId || status.state === 'original') return;
            await new Promise((resolve) => setTimeout(resolve, 100));
            status = await pageStatus(tabId);
            await refreshFrames();
            draw();
            poll();
          },
        }),
        h('span', { class: 'track' }),
        '원문과 함께 표시',
      ),
      site
        ? h(
            'div',
            { class: 'auto' },
            h(
              'label',
              { class: 'switch' },
              h('input', {
                type: 'checkbox',
                role: 'switch',
                checked: !!autoRule,
                onchange: async (e: Event) => {
                  const input = e.target as HTMLInputElement;
                  if (input.checked) {
                    const chosen = scope;
                    if (!chosen) {
                      input.checked = false;
                      return;
                    }
                    // The browser takes a permission request only straight from the user's click, so
                    // it goes first, before anything is awaited.
                    const request = browser.permissions.request({ origins: sitePatterns(chosen) }).catch(() => false);
                    // Pending until answered: the prompt can close this popup, and then the background
                    // applies the scope once the browser grants it.
                    const pending: PendingScope = { scope: chosen, host: site };
                    await updatePending((all) => [...all.filter((p) => !samePending(p, pending)), pending]);
                    const granted = await request;
                    // Saved before the request stops pending, so the background never takes the
                    // granted origins for an embed's.
                    if (granted) await applyAutoSitesChange(enableScope(await getAutoSites(), chosen, site));
                    await updatePending((all) => all.filter((p) => !samePending(p, pending)));
                    if (!granted) {
                      input.checked = false;
                      return;
                    }
                  } else {
                    // Only this host: a broader rule covering it keeps translating its other hosts.
                    await applyAutoSitesChange(disableHost(await getAutoSites(), site));
                  }
                  cover = await autoCoverFor(url);
                  autoRule = cover && cover.permitted && !cover.excluded ? cover.rule : null;
                  if (autoRule && tabId && status.state === 'original') {
                    status = await act(tabId, 'translate-page');
                    await refreshFrames();
                    poll();
                  }
                  draw();
                },
              }),
              h('span', { class: 'track' }),
              '이 사이트는 항상 자동 번역',
            ),
            !autoRule && scopes.length
              ? h(
                  'label',
                  { class: 'scope' },
                  '자동 번역 범위',
                  h(
                    'select',
                    {
                      onchange: (e: Event) => {
                        scope = scopes[Number((e.target as HTMLSelectElement).value)]?.rule;
                      },
                    },
                    scopes.map((option, index) =>
                      h(
                        'option',
                        { value: String(index), selected: !!scope && sameRule(option.rule, scope) },
                        option.label,
                      ),
                    ),
                  ),
                )
              : '',
            h(
              'div',
              { class: 'muted' },
              autoRule
                ? autoRule.key === site
                  ? `자동 번역 범위: ${scopeLabel(autoRule)}`
                  : `자동 번역 범위: ${scopeLabel(autoRule)}. 끄면 ${site}만 제외합니다.`
                : cover?.excluded
                  ? `${site} 페이지는 자동 번역에서 제외되어 있습니다.`
                  : status.state === 'original'
                    ? ''
                    : '켜면 선택한 범위의 접근 권한을 요청합니다.',
            ),
            cover?.permitted && cover.rule.key !== site
              ? h(
                  'a',
                  {
                    class: 'turn-off',
                    onclick: async () => {
                      await stopAutoSites(url);
                      cover = null;
                      autoRule = null;
                      draw();
                    },
                  },
                  `${cover.rule.key} 사이트 자동 번역 끄기`,
                )
              : '',
          )
        : '',
      h('div', {}, h('div', { class: 'muted' }, `이 페이지에 적용되는 사전 ${rules.length}개`)),
      rules.length
        ? h(
            'ul',
            { class: 'rules' },
            rules.map((r) => h('li', {}, `${r.name} `, h('span', { class: 'muted' }, `(${MATCH_TYPE_LABELS[r.matchType]}, ${r.entries.length}개)`))),
          )
        : '',
      h(
        'footer',
        {},
        h('a', { onclick: () => openOptions(host ? `?newHost=${encodeURIComponent(host)}` : '') }, '+ 이 사이트 사전 만들기'),
        h('a', { onclick: () => openOptions() }, '설정'),
      ),
    );
  };

  const poll = (): void => {
    clearInterval(timer);
    if (!tabId || status.state !== 'translating') return;
    timer = setInterval(async () => {
      status = await pageStatus(tabId);
      await refreshFrames();
      draw();
      if (status.state !== 'translating') clearInterval(timer);
    }, 300);
  };

  await refreshFrames();
  draw();
  poll();
}

void render();
