# 개인정보처리방침 (Privacy Policy)

hdTrans 일본어 번역 브라우저 확장 프로그램 · 시행일 2026년 12월 13일

## 한국어

이 확장 프로그램은 개발자가 개인정보를 수집하지 않습니다. 개발자 서버는 없으며, 어떤 데이터도 개발자에게 전달되지 않습니다.

- **번역**: 사용자가 번역을 요청한 탭의 글자를 읽어, 확장 프로그램에 포함된 번역 엔진(hdTrans)으로 브라우저 안에서
  번역합니다. 페이지 내용, 주소, 방문 기록은 어떤 서버로도 보내지 않으며 개발자도 받지 않습니다.
- **저장하는 정보**:
  - 번역 설정 5가지(말투, 속성 번역, 변경 감시, 진행 표시, 원문 함께 표시)는 브라우저의 동기화 저장소(`storage.sync`)에
    저장합니다. 사용자가 브라우저의 계정 동기화(Chrome은 Google 계정, Firefox는 Mozilla 계정)를 켜 두었다면 브라우저가
    이 값을 사용자의 기기 사이에서 동기화합니다. 이 동기화는 브라우저가 하는 일이며 개발자 서버를 거치지 않습니다.
    계정 동기화를 꺼 두면 이 기기에만 남습니다.
  - 자동 번역 사이트 목록, 허용한 임베드 출처, 사용자가 직접 만든 사용자 사전은 이 브라우저의 확장 프로그램 저장소
    (`storage.local`)에만 저장하며 기기 밖으로 나가지 않습니다(아래 "Google Drive 사전 동기화"를 켠 경우의 사전 제외).
  - 확장 프로그램을 지우면 이 정보도 함께 지워집니다. 브라우저 계정 동기화에 올라간 설정 값은 브라우저의 동기화 설정에서 관리합니다.
- **Google Drive 사전 동기화 (선택, 기본 꺼짐)**: 사용자가 설정 페이지에서 "Google Drive 연결"을 직접 눌렀을 때만 켜집니다.
  - 켜면 사용자 사전을 사용자 본인의 Google Drive 안의 앱 전용 숨김 폴더(appDataFolder)에 파일 하나(`hdtrans-sync.json`)로
    저장하고 읽어서 기기 사이에서 동기화합니다. 주기(30분)와 사전을 고친 직후에 동기화하며, 이를 위해 `alarms` 권한을 씁니다.
  - 요청하는 Google OAuth 범위는 `https://www.googleapis.com/auth/drive.appdata` 하나뿐입니다. 이 확장 프로그램이 만든 숨김 폴더만
    볼 수 있고, 사용자의 다른 Drive 파일은 보거나 바꿀 수 없습니다. 이메일 주소나 프로필 정보 범위는 요청하지 않습니다.
  - 데이터는 사용자의 브라우저에서 Google API로 직접 전송되며, 개발자 서버를 거치지 않고 개발자는 받지 않습니다. 액세스 토큰은
    메모리 전용 저장소(`storage.session`)에만 두며 디스크에 쓰지 않습니다. 로그인 창은 브라우저의 `identity` 권한으로 엽니다.
  - 켜져 있을 때만 `accounts.google.com`(로그인), `www.googleapis.com`(Drive), `oauth2.googleapis.com`(연결 해제 시 토큰 폐기)에
    접속합니다. 꺼져 있으면 이 확장 프로그램은 네트워크 요청을 하지 않습니다.
  - 연결을 해제하면 토큰을 폐기하고 동기화를 멈추며, 원하면 Drive에 있는 사본도 지웁니다. Google 계정의
    "서드 파티 앱 및 서비스"(https://myaccount.google.com/connections)에서도 언제든 권한을 거둘 수 있습니다.
  - 이 확장 프로그램의 Google API 정보 사용은 Limited Use 요구사항을 포함해
    [Google API 서비스 사용자 데이터 정책](https://developers.google.com/terms/api-services-user-data-policy)을 준수합니다
    (hdTrans's use and transfer to any other app of information received from Google APIs will adhere to Google API Services
    User Data Policy, including the Limited Use requirements).
    Google API로 받은 정보는 사용자 사전을 동기화하는 기능을 제공하는 데만 쓰며, 광고에 쓰거나 제3자에게 전송·판매하지 않고,
    사람이 읽지 않습니다(개발자는 아예 받지 않습니다).
- **네트워크**: 번역할 때 확장 프로그램은 자신의 패키지에 든 파일(번역 엔진과 사전)만 읽으며 외부 서버에 접속하지 않습니다.
  외부 접속은 위의 Google Drive 사전 동기화를 사용자가 켠 경우에만 일어납니다.
- **분석·광고**: 사용 통계, 오류 보고, 광고, 추적 도구를 쓰지 않습니다.
- **제3자 제공**: 개발자가 수집하는 정보가 없으므로 판매하거나 제3자에게 제공하는 정보도 없습니다. 사용자가 켠 동기화가 쓰는
  Google(Drive)과 브라우저 계정 동기화(Google·Mozilla)는 사용자와 해당 회사 사이의 서비스이며 각 회사의 개인정보 정책을 따릅니다.
- **권한**: 최소 권한 원칙에 따라 기본적으로 어떤 사이트의 접근 권한도 요구하지 않습니다. 우클릭 메뉴, 툴바(주소창) 아이콘, 단축키로 번역을
  요청한 탭에만 일시적으로 접근합니다. 사용자가 팝업에서 자동 번역 범위를 골라 켠 경우 그 범위(현재 호스트,
  현재 호스트와 하위 도메인, 상위/루트 도메인과 하위 도메인)에 대한 접근 권한만 브라우저에 요청하며, 허용하면 그
  범위를 열 때 자동으로 번역합니다. 이 권한은 브라우저의 확장 프로그램 설정에서 언제든 거둘 수 있고, 설정에서
  그 범위를 끄거나 팝업에서 범위 전체를 끄면 즉시 취소됩니다. 선택한 범위 목록은 이 기기의 `storage.local`에만
  저장하고, 설정 페이지의 "사이트 접근 권한"에서 확인하고 취소할 수 있습니다.
  더 넓은 범위에 포함된 사이트(예: `example.com` 범위의 `www.example.com`)에서 팝업 스위치를 끄면 그 사이트만
  자동 번역에서 제외됩니다. 제외는 그 사이트의 번역을 건너뛸 뿐 범위의 접근 권한을 취소하지 않으며, 권한은 그
  범위를 끌 때 취소됩니다. 제외 목록도 `storage.local`에만 저장하고 설정 페이지에서 해제할 수 있습니다.
  페이지에 포함된 다른 사이트의 iframe(임베드)을 번역할 때도
  모든 사이트 권한을 요구하지 않으며, 팝업에서 사용자가 허용한 프레임 출처만 요청합니다. 허용한 출처 목록도
  `storage.local`에만 저장하고 설정 페이지에서 언제든 권한을 취소할 수 있습니다. 사이트나 임베드마다 권한을 허용하기 번거로운 사용자는 설정 페이지 하단의 "모든 페이지 접근 허용"으로
  예외적으로 모든 http(s) 사이트 접근 권한을 한 번에 허용할 수 있으며, 이때만 모든 사이트 접근 권한이 생깁니다. 허용하면
  임베드 출처별 요청이 필요 없어지고 사이트별 자동 번역을 켤 때 권한을 묻지 않지만, 자동 번역은 여전히 사이트별로
  켭니다. 이 권한도 설정에서 언제든 취소할 수 있습니다. 페이지에 표시되는 임베드 안내는 이미 주입된 번역 스크립트가
  그리는 것으로, 별도의 접근 권한을 쓰지 않습니다.

이 방침이 바뀌면 이 문서와 저장소의 변경 기록에 남깁니다.

**변경 내역**: 2026년 12월 13일 — 자동 번역 범위(현재 호스트, 하위 도메인 포함, 상위/루트 도메인 포함) 선택과
범위 안 사이트별 제외를 추가하고, `www` 호스트를 별개의 범위로 다루도록 바꿨습니다. 새 권한이나 외부 접속은 없습니다.
(이전: 2026년 12월 11일, 번역 설정의 브라우저 계정 동기화(`storage.sync`), 선택 기능인 Google Drive 사전 동기화,
새 권한 `identity`·`alarms`, 선택 기능이 켜졌을 때의 네트워크 접속 추가. 2026년 10월 23일, 외부 접속 없음)

 문의는
[GitHub 이슈](https://github.com/laskaflask/hdtrans-browser-extension/issues)로 받습니다.

## English

The developer does not collect personal data through this extension. There is no developer server, and no data is sent to the developer.

- **Translation**: When you ask it to translate a tab, it reads that page's text and translates it inside your
  browser with the bundled hdTrans engine. Page content, addresses and browsing history are never sent to any server,
  and the developer never receives them.
- **Stored data**:
  - The five translation settings (speech style, attribute translation, change watching, progress display, show
    original alongside) are stored in the browser's sync storage (`storage.sync`). If you have turned on your browser's
    account sync (Chrome: Google account, Firefox: Mozilla account), the browser syncs these values between your
    devices. That sync is done by the browser and does not pass through any developer server. With browser sync off they
    stay on this device.
  - The list of automatic-translation scopes, the hosts excluded from them, the embed origins you allowed and the
    user dictionaries you create are stored only in the extension's local storage (`storage.local`) in this browser
    and do not leave the device (except the dictionaries if you turn on "Google Drive dictionary sync" below).
  - All of it is removed with the extension. Settings already in browser account sync are managed in the browser's sync settings.
- **Google Drive dictionary sync (optional, off by default)**: Turned on only when you click "Connect Google Drive"
  on the settings page.
  - When on, your user dictionaries are saved to, and read from, a single file (`hdtrans-sync.json`) in the hidden
    app-data folder (appDataFolder) of your own Google Drive, to keep your devices in sync. It syncs periodically
    (every 30 minutes) and shortly after you edit a dictionary, using the `alarms` permission.
  - The only Google OAuth scope requested is `https://www.googleapis.com/auth/drive.appdata`. The extension can see only
    the hidden folder it created and cannot view or change any of your other Drive files. No email or profile scope is requested.
  - Data goes from your browser directly to Google's APIs; it does not pass through any developer server and the
    developer does not receive it. The access token is kept only in memory-only storage (`storage.session`) and is never
    written to disk. The sign-in window is opened with the browser's `identity` permission.
  - Only while it is on does the extension connect to `accounts.google.com` (sign-in), `www.googleapis.com` (Drive) and
    `oauth2.googleapis.com` (revoking the token when you disconnect). While it is off, the extension makes no network requests.
  - When you disconnect, the token is revoked, syncing stops, and, if you choose, the copy in Drive is deleted. You can
    also withdraw access at any time under "Third-party apps & services" in your Google Account (https://myaccount.google.com/connections).
  - hdTrans's use and transfer to any other app of information received from Google APIs will adhere to the
    [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy),
    including the Limited Use requirements. Information received from Google APIs is used only to provide the dictionary
    sync feature; it is not used for advertising, not transferred or sold to third parties, and not read by humans
    (the developer never receives it at all).
- **Network**: For translation, the extension only reads files packaged with it (the engine and dictionary) and does not
  connect to any server. Outside connections happen only if you turn on the Google Drive dictionary sync above.
- **Analytics and ads**: No usage statistics, crash reporting, advertising or tracking.
- **Third parties**: The developer collects nothing, so nothing is sold or shared. Google (Drive) used by sync you turn on,
  and browser account sync (Google, Mozilla), are services between you and those companies and follow their privacy policies.
- **Permissions**: By default no access to all websites is requested. The extension gets temporary access only to
  the tab you ask to translate (context menu, toolbar or address bar icon, keyboard shortcut). Only when you choose
  an automatic-translation scope in the popup does it ask the browser for access to that scope (the current host,
  the host and its subdomains, or a parent/root domain and its subdomains), and once you allow it, pages in that
  scope are translated automatically. A `www` host is a scope of its own, separate from the bare domain. You can
  take the permission back at any time in the browser's extension settings, and turning a scope off in the settings
  page, or turning the whole scope off from the popup, returns it. The list of chosen scopes is stored only in this
  device's `storage.local`, and the settings page's "site access" section shows and can return each one. Turning
  the popup's switch off on a host inside a broader scope (such as `www.example.com` in an `example.com` scope)
  only excludes that host: its pages are no longer translated automatically, but the scope keeps its access
  permission until you turn the scope itself off. The exclusion list is also stored only in `storage.local`, and the
  settings page can remove each exclusion. Cross-site iframes embedded in a page are
  translated only after you allow that frame's origin from the popup; the origins you allowed are also stored only in
  `storage.local`, and you can return each one in the extension's settings. The settings page also offers
  "Allow access to all pages", which requests access to all http(s) sites at once. Only then does the extension hold
  access to all websites. With it, embed origins no longer need separate permission and enabling a site's automatic
  translation asks for nothing, but automatic translation is still enabled site by site. You can return this
  permission in the settings as well. The embed notice shown on a page is drawn by the translation script that is
  already running there and uses no additional access.

Changes to this policy are recorded in this document and the repository history.

**Change log**: December 13, 2026 — added the choice of automatic-translation scope (the current host, with its
subdomains, or a parent/root domain) and per-host exclusions inside a scope, and made a `www` host a scope of its own.
No new permissions or network access.
(Previously, December 11, 2026: added browser account sync of translation settings (`storage.sync`), the optional
Google Drive dictionary sync, the new permissions `identity` and `alarms`, and the network access made only when that
option is on. October 23, 2026: no outside connections.)

 Questions:
[GitHub issues](https://github.com/laskaflask/hdtrans-browser-extension/issues).
