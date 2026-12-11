// Google Drive appDataFolder access for the optional dictionary sync. The OAuth client is a
// "Web application" client used with the implicit flow, so there is no client secret here;
// the client ID is public. The only scope is drive.appdata: a hidden folder this extension
// owns in the user's Drive, with no access to their other files.

export const GOOGLE_CLIENT_ID = '34677177454-e2kodim2drlsboke2kplougoe84ta3mm.apps.googleusercontent.com';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export interface AccessToken {
  token: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export interface DriveFile {
  id: string;
  name: string;
  modifiedTime: string;
  version: string;
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** The redirect URL registered with the Google OAuth client. Firefox's getRedirectURL() is on
 *  extensions.allizom.org, and Google's consent screen then names "allizom.org" instead of the app;
 *  the loopback form Firefox also accepts (86+) shows the app name. Chrome's chromiumapp.org URL is fine. */
export function oauthRedirectUrl(): string {
  const url = browser.identity.getRedirectURL();
  if (!import.meta.env.FIREFOX) return url;
  return `http://127.0.0.1/mozoauth2/${new URL(url).hostname.split('.')[0]}`;
}

export interface TokenOptions {
  interactive: boolean;
  /** Overrides the redirect URL (defaults to oauthRedirectUrl()). */
  redirectUrl?: string;
}

/** Runs the implicit OAuth flow. With interactive false it only succeeds when Google can answer
 *  without showing anything (prompt=none), which is how an expired token is renewed. */
export async function getAccessToken({ interactive, redirectUrl }: TokenOptions): Promise<AccessToken> {
  const redirect = redirectUrl ?? oauthRedirectUrl();
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    response_type: 'token',
    redirect_uri: redirect,
    scope: DRIVE_SCOPE,
    include_granted_scopes: 'true',
    ...(interactive ? {} : { prompt: 'none' }),
  }).toString();
  const started = Date.now();
  const result = await browser.identity.launchWebAuthFlow({ url: url.toString(), interactive });
  if (!result) throw new DriveError('로그인 창이 결과 없이 닫혔습니다.');
  const params = new URLSearchParams(new URL(result).hash.slice(1));
  const error = params.get('error');
  if (error) throw new DriveError(`Google 로그인 오류: ${error}`);
  const token = params.get('access_token');
  if (!token) throw new DriveError('Google 로그인 응답에 토큰이 없습니다.');
  const expiresIn = Number(params.get('expires_in') ?? 3600);
  // Renew a minute early so a request does not start with a token about to expire.
  return { token, expiresAt: started + (expiresIn - 60) * 1000 };
}

async function request(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).error?.message ?? detail;
    } catch {
      // not JSON
    }
    throw new DriveError(`Drive ${res.status}: ${detail}`, res.status);
  }
  return res;
}

const FILE_FIELDS = 'id,name,modifiedTime,version';

export async function findFile(token: string, name: string): Promise<DriveFile | undefined> {
  const q = `name = '${name.replace(/['\\]/g, '\\$&')}' and trashed = false`;
  const url = `${API}/files?${new URLSearchParams({ spaces: 'appDataFolder', q, fields: `files(${FILE_FIELDS})`, pageSize: '10' })}`;
  const { files } = (await (await request(token, url)).json()) as { files: DriveFile[] };
  return files[0];
}

export async function readFile(token: string, id: string): Promise<string> {
  return (await request(token, `${API}/files/${id}?alt=media`)).text();
}

/** Creates the file in appDataFolder, or replaces the content of the file with this id. */
export async function writeFile(token: string, name: string, content: string, id?: string): Promise<DriveFile> {
  if (id) {
    const res = await request(token, `${UPLOAD}/files/${id}?uploadType=media&fields=${FILE_FIELDS}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
    return res.json();
  }
  const boundary = `hdtrans${crypto.randomUUID()}`;
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify({ name, parents: ['appDataFolder'] }),
    `--${boundary}`,
    'Content-Type: application/json',
    '',
    content,
    `--${boundary}--`,
    '',
  ].join('\r\n');
  const res = await request(token, `${UPLOAD}/files?uploadType=multipart&fields=${FILE_FIELDS}`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return res.json();
}

export async function deleteFile(token: string, id: string): Promise<void> {
  await request(token, `${API}/files/${id}`, { method: 'DELETE' });
}

/** Revokes the grant behind an access token (used when sync is switched off). */
export async function revokeToken(token: string): Promise<void> {
  await fetch(`https://oauth2.googleapis.com/revoke?${new URLSearchParams({ token })}`, { method: 'POST' });
}
