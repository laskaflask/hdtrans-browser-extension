# Chrome 웹 스토어 개인정보 탭

Chrome 웹 스토어 개발자 대시보드의 "개인정보 보호" 탭에 넣는 답변입니다. 대시보드는 영어 답변을 권하므로 입력할 글은
영어로 두고, 한국어 설명을 함께 적습니다. 권한이나 데이터 처리가 바뀌면 같이 고칩니다.

## 단일 목적 (Single purpose)

한 가지 좁은 목적을 설명하는 칸입니다.

```text
Translates the Japanese text of the web page the user asks to translate into Korean, locally in the browser, and puts the page back on request.
```

## 권한 사용 이유 (Permission justification)

매니페스트의 권한마다 한 칸씩 있습니다. Chrome 빌드의 권한은 `activeTab`, `scripting`, `contextMenus`, `storage`,
`offscreen`, `identity`, `alarms`이며 필수 호스트 권한은 없습니다. 선택 호스트 권한(`optional_host_permissions`)만 따로 선언합니다.

**activeTab**

```text
Gives temporary access to the current tab only when the user starts a translation (context menu, toolbar popup or keyboard shortcut), so the extension can read and replace that page's Japanese text. No host permissions are requested.
```

**scripting**

```text
Injects the extension's own translation script (content-scripts/translator.js, packaged in the extension) into the tab the user asked to translate, using the access granted by activeTab, and into the frames of that page that the extension is allowed to read. The script is not injected into any other page.
```

**Host permissions (optional: http://*/*, https://*/*)**

```text
Nothing is granted at install (principle of least privilege). When the user chooses an automatic-translation scope in the popup, the extension requests access only to that scope (the current host, the host and its subdomains, or a parent/root domain and its subdomains) so its Japanese pages translate automatically when they load. A `www` host is a scope of its own. Likewise, when a translated page includes a cross-site iframe, the user can click "allow embed translation" in the popup to grant access only to that embed's origin. Users who do not want per-site or per-embed prompts can optionally grant access to all http(s) pages in the settings page. Any granted permission can be revoked at any time in the extension settings or the browser.
```

**contextMenus**

```text
Adds a single page context menu item that translates the page or, once translated, restores the original text (and notes if any cross-site embeds still need permission).
```

**storage**

```text
Saves the user's five translation settings (speech style, attribute translation, change watching, progress display, show original alongside) in chrome.storage.sync, which the browser syncs across the user's devices only if the user has Chrome sync on. Saves the user dictionaries they create and the automatic-translation scopes, exclusions and embed origins they chose in chrome.storage.local on this device. Holds the Google access token of the optional Drive sync only in memory (chrome.storage.session).
```

**identity**

```text
Used only for the optional "Connect Google Drive" button on the settings page. chrome.identity.launchWebAuthFlow opens Google's sign-in window so the user can grant the single scope https://www.googleapis.com/auth/drive.appdata, which lets the extension keep one dictionary backup file (hdtrans-sync.json) in a hidden app-data folder of the user's own Google Drive. It is never called unless the user clicks that button, and the extension requests no email or profile scope.
```

**alarms**

```text
Schedules the optional Drive dictionary sync: a periodic sync every 30 minutes and a short delayed sync after the user edits a dictionary, so the sync survives the service worker going idle. No alarm exists while Drive sync is off.
```

**offscreen**

```text
Runs the bundled hdTrans translation engine (WebAssembly) and keeps its dictionary loaded in an offscreen document, because the service worker cannot host it. The offscreen document only translates text passed from the extension; it loads nothing from the network.
```

## 원격 코드 (Remote code)

- 선택: **No, I am not using remote code.**
- 엔진(WebAssembly), 런타임, 사전이 모두 확장 패키지 안에 있고, 외부에서 스크립트를 불러오거나 `eval`을 쓰지 않습니다.
- Drive 동기화는 Google API로 JSON 데이터를 주고받을 뿐 실행할 코드를 받지 않습니다(`fetch`로 받은 JSON을 데이터로만 처리).

## 데이터 사용 (Data usage)

**수집하는 데이터 항목: 기본 답은 하나도 체크하지 않습니다.**

근거(Chrome 웹 스토어의 "수집"은 개발자 또는 제3자에게 전송되는 것을 뜻함):

- 번역: 사용자가 요청한 페이지의 글자를 읽지만 처리는 모두 브라우저 안에서 끝나고 어디로도 보내지 않습니다.
- 번역 설정 5가지: `chrome.storage.sync`에 저장되며, 사용자가 Chrome 동기화를 켰다면 브라우저가 Google 계정으로 동기화합니다.
  개발자가 받지 않고 개인 정보도 담지 않으며(말투 등 선택값), 브라우저 기능이므로 확장의 수집으로 보지 않습니다.
- Drive 사전 동기화(선택, 기본 꺼짐): 사용자가 "Google Drive 연결"을 눌렀을 때만 사용자 사전(사용자가 직접 입력한 단어 규칙)을
  **사용자 본인의 Google Drive** 숨김 폴더(`drive.appdata`)에 저장합니다. 데이터는 브라우저에서 Google API로 직접 가고
  개발자 서버는 없으며 개발자는 받지 못합니다. 따라서 개발자나 제3자에게 전송되는 "수집"이 아니라 사용자 본인 계정에 대한 저장이며,
  어느 데이터 항목에도 해당하지 않는 것으로 봅니다. 사용자 사전의 내용(일본어-한국어 단어 규칙)은 개인 식별 정보, 웹 기록, 웹사이트
  콘텐츠가 아니라 사용자가 만든 설정 데이터이고, 사용자 사전의 주소 패턴은 사용자가 입력한 값일 뿐 방문 기록이 아닙니다.
  이메일·프로필 범위도 요청하지 않으므로 "개인 식별 정보"나 "인증 정보"도 받지 않습니다. 액세스 토큰은 "인증 정보"에 가깝지만 개발자나 제3자에게
  전송되지 않고 메모리(`storage.session`)에만 있어 수집이 아닙니다.

> 심사에서 Drive 동기화나 페이지 글자 읽기를 문제 삼으면, 가장 가까운 항목은 "웹사이트 콘텐츠"(사전에 사용자가 쓴 텍스트·주소 패턴)와
> "인증 정보"(Google 액세스 토큰)입니다. 이 경우 해당 항목만 체크하고 용도를 "앱 기능(사전 동기화)", 전송 대상을 "사용자 본인의 Google Drive,
> 개발자에게는 전송하지 않음"으로 적습니다. 인증 세 가지는 그대로 체크합니다.
> 또 Drive 범위 `drive.appdata`는 민감/제한 범위가 아니라 OAuth 앱 검증 때 보안 평가는 필요 없지만, 동의 화면과 개인정보처리방침 링크, Limited Use
> 문구는 [docs/privacy.md](../privacy.md)에 넣어 두었습니다.

**인증 (세 가지 모두 체크)**

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

## 개인정보처리방침 URL

```text
https://github.com/laskaflask/hdtrans-browser-extension/blob/main/docs/privacy.md
```

개발자가 수집하는 데이터가 없으면 필수 칸은 아니지만, Drive 연결(Google OAuth)을 쓰므로 OAuth 동의 화면에도 같은 주소를 넣고 Google 정책 문구가 포함된 이 문서를 가리킵니다. 이 주소는 저장소를 푸시한 뒤에 열립니다.
