import {io, type Socket} from 'socket.io-client';
export class ApiError extends Error { constructor(public code: string, public status = 0, public detail?: Record<string, unknown>) { super(code); } }
let access: string | null = null, socket: Socket | null = null; let onRole: ((role: string) => void) | null = null; let onEnd: (() => void) | null = null;
export const hasSession = () => Boolean(access);
export const listen = (role: (r: string) => void, end: () => void) => { onRole = role; onEnd = end; };
const raw = async (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers); headers.set('X-Awaaz-Web', '1'); if (access) headers.set('Authorization', 'Bearer ' + access); if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  try { return await fetch('/api' + path, {...init, headers}); } catch { throw new ApiError(navigator.onLine ? 'NETWORK' : 'NETWORK'); }
};
const fail = async (r: Response) => { let b: any = {}; try { b = await r.json(); } catch { /* not JSON */ } throw new ApiError(b.error || (r.status === 503 ? 'DATABASE_UNAVAILABLE' : 'PROCESSING_FAILED'), r.status, b.detail); };
export function setAccess(token: string | null) { access = token; if (socket) { socket.auth = {token}; } }
let refreshing: Promise<boolean> | null = null;
/** One refresh at a time, across tabs too, because every refresh rotates the cookie. */
export function refresh(): Promise<boolean> {
  return refreshing ??= (async () => {
    const run = async () => { access = null; const r = await raw('/auth/refresh', {method: 'POST', body: '{}'}); if (!r.ok) { if (r.status === 401) return false; await fail(r); } const v = await r.json(); setAccess(v.access); onRole?.(v.role); return true; };
    try { return navigator.locks ? await navigator.locks.request('awaaz-refresh', run) as boolean : await run(); } finally { refreshing = null; }
  })();
}
async function call(path: string, init?: RequestInit) {
  let r = await raw(path, init); if (r.status === 401 && access && !path.startsWith('/auth')) { if (await refresh()) r = await raw(path, init); else { onEnd?.(); throw new ApiError('AUTH_REQUIRED', 401); } }
  if (!r.ok) await fail(r); return r;
}
export const get = async <T = any>(path: string): Promise<T> => (await call(path)).json();
export const post = async <T = any>(path: string, body?: unknown): Promise<T> => (await call(path, {method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {})})).json();
export async function download(path: string) {
  const r = await call(path), name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || 'awaaz', url = URL.createObjectURL(await r.blob()), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function connect(events: Record<string, (p: any) => void>) {
  disconnect(); socket = io({auth: {token: access}, reconnectionDelayMax: 15000}); for (const [k, f] of Object.entries(events)) socket.on(k, f);
  // The server closes the socket when the access token expires; reconnect with a fresh one.
  socket.on('disconnect', reason => { if (reason === 'io server disconnect') void refresh().then(ok => { if (ok) socket?.connect(); else onEnd?.(); }).catch(() => setTimeout(() => socket?.connect(), 5000)); });
  socket.on('connect_error', e => { if (e.message === 'Unauthorized') void refresh().then(ok => { if (ok) setTimeout(() => socket?.connect(), 1000); }).catch(() => {}); });
  return socket;
}
export function disconnect() { socket?.removeAllListeners(); socket?.disconnect(); socket = null; }
