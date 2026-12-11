import { resolve } from 'node:path';
import { defineConfig } from 'wxt';

// Copied into the extension's hdtrans/ folder as-is (not bundled). The engine is our build
// without run-time code generation (scripts/build-engine.sh); the runtime wrapper and the
// dictionary come from the hdtrans npm package of the same version.
const vendorDir = resolve(import.meta.dirname, 'vendor/hdtrans');
const hdtransDist = resolve(import.meta.dirname, 'node_modules/hdtrans/dist');
const ENGINE_FILES = [
  ...['hdtrans_engine.js', 'hdtrans_engine.wasm'].map((file) => resolve(vendorDir, file)),
  ...['runtime.js', 'dicts.hdsnap', 'dicts.txt'].map((file) => resolve(hdtransDist, file)),
  ...['LICENSE', 'NOTICE', 'THIRD-PARTY-NOTICES.txt'].map((file) => resolve(hdtransDist, '..', file)),
];
// The license and notices go with every build (AGPL, and the notices of bundled software).
// A development-only public key (HDTRANS_DEV_KEY=1) so an unpacked install keeps one ID,
// ajaccagondgdoomejndebnniogciomon, whose Google OAuth redirect URL is registered. It is not the
// store item's key: with the store ID, Chrome sync or the updater replaced the unpacked copy with
// the store version. Store packages must not include any key.
const CHROME_DEV_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAi6beLFCGy4ej3SxENkDr+v3KPXYTbXZ3NxzEOjOn26lr4QLuZJlNKbZUvp05jR6W/QUjAZG8Jc2Q/IQvbzZMFCd4aTw3v1seVdnU6aI2B29Bwpf9ZZyC3yunhZ0qTL7+7xzcPVqwBDGQGlBenCGMk5ZHncEYHaIAVtth7IKQllazw90AiZwLey6Gl2kQ7kniDXvqZZgNFN+iXbRbJ+FLuATZC5ODi+Z5q1kJjE0z5xl/tQLsKxv/t++Wlvx5n6crymRghXkKh88FQEke0GdhZcvaZpveon3qQAj/cd1rwa2BoLjxl5BA/mbQRHNxdrHLEgKX/UPYAC+8RTrWB7USywIDAQAB';

const LICENSE_FILES = [
  { absoluteSrc: resolve(import.meta.dirname, 'LICENSE'), relativeDest: 'LICENSE.txt' },
  { absoluteSrc: resolve(import.meta.dirname, 'THIRD-PARTY-NOTICES.txt'), relativeDest: 'THIRD-PARTY-NOTICES.txt' },
];

export default defineConfig({
  // Firefox is a required target, built as MV3 like Chrome.
  manifestVersion: 3,
  manifest: ({ browser }) => ({
    name: 'hdTrans 일본어 번역',
    description: 'hdTrans WebAssembly 엔진으로 일본어 웹 페이지를 한국어로 번역합니다. 번역은 모두 브라우저 안에서 합니다.',
    // Chrome hosts the engine in an offscreen document; Firefox in its background page.
    permissions: ['contextMenus', 'storage', 'activeTab', 'scripting', 'identity', 'alarms', ...(browser === 'firefox' ? [] : ['offscreen'])],
    // Nothing is asked at install. Sites the user chooses to translate automatically are requested one by one.
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
    commands: {
      'toggle-translation': {
        suggested_key: { default: 'Alt+Shift+T' },
        description: '페이지 번역 / 원래대로',
      },
    },
    ...(browser !== 'firefox' && process.env.HDTRANS_DEV_KEY && { key: CHROME_DEV_KEY }),
    ...(browser === 'firefox' && {
      page_action: {
        show_matches: ['http://*/*', 'https://*/*', 'file://*/*'],
      },
      browser_specific_settings: {
        gecko: {
          id: 'hdtrans-ja-ko@hdtrans-browser-extension',
          // data_collection_permissions needs 140 on desktop and 142 on Android.
          strict_min_version: '142.0',
          // Nothing leaves the browser: translation and dictionaries are local.
          data_collection_permissions: { required: ['none'] },
        },
        gecko_android: { strict_min_version: '142.0' },
      },
    }),
  }),
  // Types only; the runtime is loaded from the copied files (bundling it would also bundle
  // the npm package's engine, which it imports). The package's main entry imports node:fs.
  alias: { 'hdtrans-runtime': resolve(hdtransDist, 'runtime') },
  hooks: {
    // WXT turns the runtime content script's matches into host_permissions. The script is
    // injected with activeTab on a menu, popup or shortcut action, so no site access is asked for.
    'build:manifestGenerated': (_wxt, manifest) => {
      delete manifest.host_permissions;
      // Browser automation cannot grant activeTab; end-to-end test builds get localhost instead.
      if (process.env.HDTRANS_E2E) manifest.host_permissions = ['http://localhost/*'];
    },
    'build:publicAssets': (_wxt, files) => {
      for (const file of ENGINE_FILES) {
        files.push({ absoluteSrc: file, relativeDest: `hdtrans/${file.split('/').pop()}` });
      }
      files.push(...LICENSE_FILES);
    },
  },
});
