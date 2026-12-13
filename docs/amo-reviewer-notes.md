# AMO 검토자 메모

Firefox 애드온(AMO)에 제출할 때 "Notes to Reviewer" 칸에 붙여 넣는 글입니다. 검토자가 읽으므로 영어로 씁니다.
버전, linter 결과, 빌드 방법이 바뀌면 같이 고칩니다. 아래 경고 위치는 `npx web-ext lint -s .output/firefox-mv3`
결과입니다.

---

**What it does.** Translates Japanese web pages into Korean on request (page action popup or context
menu). Translation runs entirely inside the extension with the open-source hdTrans engine
(https://github.com/sokcuri/hdTrans, AGPL-3.0-only) compiled to WebAssembly. No page text or other data
leaves the browser during translation, and nothing is fetched from the network for it: the engine and
its dictionary are packaged in the extension (`hdtrans/`). The only network access is the optional Google
Drive dictionary sync described under "Network access" below; it is off by default. The manifest declares
`data_collection_permissions: required: ["none"]` (the developer receives no data; see below).

**Permissions.** `activeTab` + `scripting`: the page script is injected only into the tab the user
asks to translate (no host permissions are required). `optional_host_permissions` (`http://*/*`,
`https://*/*`): nothing is granted at install. When the user chooses an automatic-translation scope in the
popup, the popup requests the host permission for that scope (the current host, the host and its
subdomains, or a parent/root domain and its subdomains) with `permissions.request` from the click
handler; once granted, the background script injects the same page script and starts the translation
when a page in that scope finishes loading. A `www` host is its own scope. Turning the option off on
the host the scope was chosen for removes the permission again. Turning it off on another host inside
a broader scope only excludes that one host (an exact host name kept in `storage.local`): the scope and
its permission stay until the user turns the scope off, from a link in the popup or in the settings
page. The settings page lists chosen scopes, exclusions and allowed embed origins, each with a button to
undo it. The same optional permissions are used for
cross-site iframes: when a
translated page contains an embed the extension may not read, the popup shows an "allow embed
translation" button and the page shows a small notice; only that frame's origin (for example
`https://platform.twitter.com/*`) is requested, from the user's click in the popup. Users who do not
want to grant origins one by one can use the "allow access to all pages" button in the settings page,
which requests `http://*/*` and `https://*/*` at once; it can be revoked there. Nothing is requested at
install. The notice is a DOM element created by the page script that is already running in the tab; it
reads no cross-origin content and needs no additional permission. `contextMenus`: a single item that
translates the page or restores it once translated. When a translated page has unreadable embeds, that
item's title mentions how many need permission; a second item is avoided because browsers would put
both in a submenu.
`storage`: the five translation settings in `storage.sync` (synced by the browser through the user's own Mozilla
account only if they enabled Firefox Sync), and the user's dictionaries, allowed sites and embed origins in
`storage.local`. The optional Drive access token is kept only in `storage.session` (memory).
`identity`: used only by `browser.identity.launchWebAuthFlow` when the user clicks "Google Drive 연결" (connect
Google Drive) on the settings page. `alarms`: schedules the optional Drive sync (every 30 minutes, and 30 seconds
after a dictionary edit); no alarm exists while sync is off.
Frames marked `translate="no"` or `.notranslate` are never translated, even when their origin is
allowed.

**Network access (optional feature only).** Off by default. Only after the user clicks "Google Drive 연결"
on the settings page does the extension contact `accounts.google.com` (OAuth sign-in via
`identity.launchWebAuthFlow`, implicit flow, public client ID, no secret), `www.googleapis.com` (Drive v3 REST) and
`oauth2.googleapis.com` (token revocation on disconnect). The single scope is
`https://www.googleapis.com/auth/drive.appdata`: the extension reads and writes one file, `hdtrans-sync.json`, containing the
user's own dictionary rules in the app-private hidden folder of the user's Drive, and cannot see other files. No
email/profile scope. Data goes directly from the browser to Google; there is no developer server, and the
developer receives nothing. With the feature off there are no requests at all. No remote code is loaded: responses are
parsed as JSON data only. The privacy policy (docs/privacy.md) documents this, including the Google API Services
User Data Policy (Limited Use) statement.

**Data collection declaration.** The manifest declares `data_collection_permissions: required: ["none"]` and no
optional categories. Reasoning: the developer runs no server and receives no data; the only data that leaves the
browser is the user's own dictionary rules (words they typed themselves, not website content or browsing activity),
and only when the user explicitly connects their own Google account, to their own Drive app folder. The user starts
it, can see it, and can stop it and delete the copy from the settings page. If you consider this transfer to the
user's own cloud account a collection category that must be declared, please tell us which one (the closest seems to
be `websiteContent`); we will add it as an optional permission requested when the user clicks "Google Drive 연결".

**How to test.** Everything except Drive sync works offline with no account: install, open any Japanese page
(any page or local HTML with Japanese text), use the page action popup or context menu to
translate. Drive sync needs a Google account: Settings page (extension options) → "Google Drive 연결" → sign in and
allow "See, create, and delete its own configuration data in your Google Drive" → the status shows the last sync time;
add a dictionary entry and the file `hdtrans-sync.json` is updated within about a minute. Disconnect with "연결 해제"
(optionally also deleting the Drive copy). If no Google account is available, the reviewer can skip this: the feature
is optional and inert unless clicked. Translation settings sync needs Firefox Sync and only changes the browser's
`storage.sync`.

**Source code.** The uploaded source package builds the extension with `npm ci && npm run build:firefox`
(Node.js 22+, npm 11, any OS); the result in `.output/firefox-mv3/` matches the submitted file
byte for byte (checked with Node 24.18 / npm 11.16). See "Firefox 애드온(AMO) 제출용 소스" in README.md.

- `hdtrans/hdtrans_engine.js`, `hdtrans/hdtrans_engine.wasm` are built from the hdTrans release tag
  matching the `hdtrans` npm version (v0.9.9) by `scripts/build-engine.sh` with Emscripten 4.0.22 and
  `-sDYNAMIC_EXECUTION=0` (so the engine creates no code at run time, as extension CSPs require).
  The build is reproducible; `vendor/hdtrans/BUILD.txt` records the inputs.
- `hdtrans/runtime.js`, `hdtrans/dicts.hdsnap` (dictionary data, ~36 MB) and `hdtrans/dicts.txt` are
  copied unmodified from the `hdtrans` npm package (version and integrity in `package-lock.json`).

**Linter warnings (3 × UNSAFE_VAR_ASSIGNMENT, "Unsafe call to import").**

- `background.js` line 2 (two warnings): `lib/engine.ts` → `extensionFiles()` loads
  `hdtrans/runtime.js` and `hdtrans/hdtrans_engine.js` with `import()`. The specifier is the
  extension's own origin (`new URL('/hdtrans/', location.origin)`) plus a fixed file name, so only
  files packaged in the extension are imported.
- `hdtrans/runtime.js` line 30: unmodified hdTrans runtime. It imports the fixed path
  `./hdtrans_engine.js` only when no engine module is passed in; the extension always passes one
  (`lib/engine.ts` → `Engine.load`), so this path is not taken.
