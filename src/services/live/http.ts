/**
 * The KDC+ backend client for live builds.
 *
 * - Returns the `data` of the backend's `{ code, message, data, errors }` envelope;
 *   failures throw the app's ServiceError with the server's message, and the field
 *   name when the server pins the problem to one (forms show it under that field).
 * - The access token is in memory (session store); the refresh token is in the
 *   Keychain. An expired access token is refreshed once (one refresh at a time),
 *   and a session that can't be refreshed ends once. An outage never signs out.
 */
import { Platform } from 'react-native';
import { ServiceError } from '../errors';
import { API_CONFIG } from '../config';
import { useSession } from '../../store/session';
import { isOffline } from '../../store/connectivity';
import { clearRefreshToken, loadRefreshToken, saveRefreshToken } from '../../store/secure';
import { firstLaunch } from '../../store/storage';
import type { PickedFile } from '../../types';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** True when the app talks to a backend on this computer (Metro's `start:local`, an emulator, a forwarded device). */
export const isLocalApi = (baseUrl: string) => /^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/i.test(baseUrl);

/**
 * The request never reached the server (no network, wrong address, timeout). Only against a
 * backend on this computer does the message name the address and how to start it; against the
 * KDC+ server doctors see plain words, never a URL or a developer command.
 */
export const unreachableMessage = (baseUrl: string = API_CONFIG.baseUrl) =>
  isLocalApi(baseUrl)
    ? `Can’t reach the KDC+ server at ${baseUrl}. Start the backend (npm run start:dev in KDC_backend); on an Android device, also run npm run api:reverse.`
    : 'Can’t connect. Check your internet connection and try again.';
/** The phone itself has no internet (NetInfo says so): the same words in every build. */
export const NO_INTERNET = 'You’re offline. Check your Wi‑Fi or mobile data and try again.';

/** A request that never reached the server: no internet, or the server couldn't be reached. */
function unreachable(): ServiceError {
  return new ServiceError('unavailable', isOffline() ? NO_INTERNET : unreachableMessage());
}

/**
 * The server answered but failed: a 5xx, or a page that isn't the API's JSON (the host's own
 * "503 Service Unavailable" HTML while the backend is down, a proxy's error page). The
 * connection is fine, so don't send people to check it.
 */
export const SERVER_DOWN = 'KDC+ is temporarily unavailable. Please try again in a few minutes.';
const SESSION_ENDED = 'Your session has ended. Please sign in again.';

let onSessionEnded: (() => void) | null = null;
let endedOnce = false;

/** Called once by the app shell: where to go when the session can't continue. */
export function setSessionEndedHandler(fn: () => void) {
  onSessionEnded = fn;
}

function sessionEnded() {
  useSession.setState({ token: null });
  void clearRefreshToken();
  if (!endedOnce) {
    endedOnce = true;
    onSessionEnded?.();
  }
}

interface Envelope<T> {
  code: number;
  message?: string;
  data?: T;
  errors?: Record<string, string[]> | null;
}

/** The API's envelope, or null when the reply isn't one (an HTML error page, an empty or cut-off body). */
async function readEnvelope<T>(r: { json: () => Promise<unknown> }): Promise<Envelope<T> | null> {
  try {
    const json = await r.json();
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as Envelope<T>) : null;
  } catch {
    return null;
  }
}

async function http<T>(method: Method, path: string, body: unknown, token: string | null): Promise<{ status: number; json: Envelope<T> | null }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_CONFIG.timeoutMs);
  try {
    let r: Response;
    try {
      r = await fetch(`${API_CONFIG.baseUrl}/${path.replace(/^\/+/, '')}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal });
    } catch {
      throw unreachable();
    }
    // A reply that isn't JSON (e.g. the host's HTML 503 page) never surfaces as a parse error.
    return { status: r.status, json: await readEnvelope<T>(r) };
  } finally {
    clearTimeout(timer);
  }
}

/** A successful status, with the API's envelope (a 2xx HTML page from a proxy or captive portal is not a success). */
const succeeded = (res: { status: number; json: Envelope<unknown> | null }) => res.status >= 200 && res.status < 300 && (res.json !== null || res.status === 204);

let refreshing: Promise<string | null> | null = null;

/** A new access token from the Keychain's refresh token; null when the session has ended. Throws on an outage. */
export function refreshSession(): Promise<string | null> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await loadRefreshToken();
      if (!refreshToken) return null;
      const { status, json } = await http<{ accessToken: string; refreshToken: string }>('POST', 'auth/refresh', { refreshToken }, null);
      if (status === 200 && json?.data) {
        // Signed out while this was on its way: don't bring the session back.
        if ((await loadRefreshToken()) !== refreshToken) return null;
        await saveRefreshToken(json.data.refreshToken);
        useSession.setState({ token: json.data.accessToken });
        return json.data.accessToken;
      }
      if (status === 401) return null;
      throw new ServiceError('unavailable', SERVER_DOWN);
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Signed in: refresh token to the Keychain, access token in memory. */
export async function adoptSession(pair: { accessToken: string; refreshToken: string }) {
  await saveRefreshToken(pair.refreshToken);
  useSession.setState({ token: pair.accessToken });
  endedOnce = false;
}

/** On launch: is there a session to continue? 'offline' when the server can't say. */
export async function restoreSession(): Promise<'signed-in' | 'signed-out' | 'offline'> {
  // iOS keeps the Keychain when an app is deleted: a reinstalled app starts signed out.
  if (firstLaunch() && Platform.OS === 'ios') await clearRefreshToken();
  try {
    if (useSession.getState().token) return 'signed-in';
    const token = await refreshSession();
    if (token) endedOnce = false;
    return token ? 'signed-in' : 'signed-out';
  } catch {
    return (await loadRefreshToken()) ? 'offline' : 'signed-out';
  }
}

/**
 * Sign-out, first step: forgets the Keychain token before any network call, so closing the app
 * midway can't leave a session to restore. Late answers then don't announce "session ended".
 */
export function forgetSession(): Promise<void> {
  endedOnce = true;
  return clearRefreshToken();
}

/** Sign-out, last step: ends the session on the server. Touches nothing local: someone else may have signed in by now. */
export async function endSession(token: string | null) {
  if (token) await http('POST', 'auth/logout', {}, token).catch(() => undefined);
}

const CODES: Record<number, string> = { 400: 'invalid', 403: 'forbidden', 404: 'not_found', 409: 'conflict', 413: 'too_large', 415: 'unsupported', 422: 'invalid', 429: 'rate_limited' };

function failure(status: number, json: Envelope<unknown> | null): ServiceError {
  // A 503 in the API's envelope carries the server's own words for maintenance; any other 5xx, or a
  // reply that isn't the API's JSON (an HTML error page), gets a plain "temporarily unavailable".
  if (status >= 500 || !json) return new ServiceError('unavailable', (status === 503 && typeof json?.code === 'number' && json.message) || SERVER_DOWN);
  const [field, messages] = Object.entries(json.errors ?? {})[0] ?? [];
  // 429: the server says how long to wait ("Please wait 23 seconds…", "Try again in 15 minutes.").
  const message = status === 429 ? json.message || 'Too many attempts. Please wait a moment and try again.' : (messages?.[0] ?? json.message ?? SERVER_DOWN);
  return new ServiceError(CODES[status] ?? 'invalid', message, field, status === 429 ? undefined : messages);
}

/**
 * One call to the backend: the envelope's data, or a ServiceError. `refresh: false` (sign-out
 * housekeeping) uses the current access token as is: no refresh, and a 401 doesn't end the session.
 */
export async function request<T = unknown>(method: Method, path: string, body?: unknown, opts: { auth?: boolean; refresh?: boolean } = {}): Promise<T> {
  const auth = opts.auth ?? true;
  let token = auth ? useSession.getState().token : null;
  if (auth && opts.refresh === false) {
    if (!token) throw new ServiceError('session_ended', SESSION_ENDED);
    const once = await http<T>(method, path, body, token);
    if (succeeded(once)) return once.json?.data as T;
    throw failure(once.status, once.json);
  }
  if (auth && !token) token = await refreshSession();
  if (auth && !token) {
    sessionEnded();
    throw new ServiceError('session_ended', SESSION_ENDED);
  }
  let res = await http<T>(method, path, body, token);
  if (auth && res.status === 401) {
    const fresh = await refreshSession();
    if (!fresh) {
      sessionEnded();
      throw new ServiceError('session_ended', SESSION_ENDED);
    }
    res = await http<T>(method, path, body, fresh);
    if (res.status === 401) {
      sessionEnded();
      throw new ServiceError('session_ended', SESSION_ENDED);
    }
  }
  if (succeeded(res)) return res.json?.data as T;
  throw failure(res.status, res.json);
}

export const api = {
  get: <T = unknown>(path: string) => request<T>('GET', path),
  post: <T = unknown>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T = unknown>(path: string, body: unknown = {}) => request<T>('PUT', path, body),
  patch: <T = unknown>(path: string, body: unknown = {}) => request<T>('PATCH', path, body),
  del: <T = unknown>(path: string) => request<T>('DELETE', path),
};

function parseEnvelope<T>(text: string): Envelope<T> | null {
  try {
    const json: unknown = JSON.parse(text);
    return json && typeof json === 'object' && !Array.isArray(json) ? (json as Envelope<T>) : null;
  } catch {
    return null;
  }
}

const MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', webp: 'image/webp' };

export interface UploadedFile {
  id: number;
  name: string;
  sizeBytes: number;
  mime: string;
}

/**
 * Uploads a picked file (POST /files, multipart) with progress. The server checks the
 * real type and size; the extension only labels the part.
 */
export async function upload(purpose: string, file: PickedFile, onProgress?: (pct: number) => void): Promise<UploadedFile> {
  const send = (token: string) =>
    new Promise<{ status: number; json: Envelope<UploadedFile> | null }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_CONFIG.baseUrl}/files`);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.timeout = 120_000;
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100)));
      xhr.onload = () => {
        resolve({ status: xhr.status, json: parseEnvelope<UploadedFile>(xhr.responseText) });
      };
      xhr.onerror = () => reject(unreachable());
      xhr.ontimeout = () => reject(unreachable());
      const form = new FormData();
      form.append('purpose', purpose);
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      form.append('file', { uri: file.uri, name: file.name, type: MIME[ext] ?? 'application/octet-stream' } as unknown as Blob);
      xhr.send(form);
    });
  let token = useSession.getState().token ?? (await refreshSession());
  if (!token) {
    sessionEnded();
    throw new ServiceError('session_ended', SESSION_ENDED);
  }
  let res = await send(token);
  if (res.status === 401) {
    token = await refreshSession();
    if (!token) {
      sessionEnded();
      throw new ServiceError('session_ended', SESSION_ENDED);
    }
    res = await send(token);
  }
  if (res.status >= 200 && res.status < 300 && res.json?.data) {
    onProgress?.(100);
    return res.json.data;
  }
  throw failure(res.status, res.json);
}

export interface DownloadedFile {
  /** From the server's Content-Type (e.g. application/pdf, image/jpeg). */
  mime: string;
  sizeBytes: number;
  /** `data:<mime>;base64,…`: images show from it, and iOS shares it as the file itself. */
  dataUri: string;
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new ServiceError('unavailable', 'Couldn’t read the file.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Downloads a file the backend serves behind the doctor's sign-in (a patient's document, a lab
 * report file), with the same token handling as every other call: refreshed once on a 401, and
 * the session ends only when it can't continue. Kept in memory only, never written to the phone.
 */
export async function download(path: string, opts: { timeoutMs?: number } = {}): Promise<DownloadedFile> {
  const get = async (token: string) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 60_000);
    try {
      return await fetch(`${API_CONFIG.baseUrl}/${path.replace(/^\/+/, '')}`, { method: 'GET', headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal });
    } catch {
      throw unreachable();
    } finally {
      clearTimeout(timer);
    }
  };
  let token = useSession.getState().token ?? (await refreshSession());
  if (!token) {
    sessionEnded();
    throw new ServiceError('session_ended', SESSION_ENDED);
  }
  let res = await get(token);
  if (res.status === 401) {
    token = await refreshSession();
    if (!token) {
      sessionEnded();
      throw new ServiceError('session_ended', SESSION_ENDED);
    }
    res = await get(token);
  }
  if (res.status < 200 || res.status >= 300) {
    const json = await readEnvelope<unknown>(res);
    if (res.status === 401) {
      sessionEnded();
      throw new ServiceError('session_ended', SESSION_ENDED);
    }
    throw failure(res.status, json);
  }
  const mime = (res.headers.get('content-type') ?? 'application/octet-stream').split(';')[0].trim().toLowerCase();
  const blob = await res.blob();
  const raw = await blobToDataUri(blob);
  // Label the data with the server's type (the platform may have dropped it).
  const dataUri = raw.replace(/^data:[^;,]*/, `data:${mime}`);
  return { mime, sizeBytes: blob.size, dataUri };
}
