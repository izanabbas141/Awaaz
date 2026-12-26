import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {translate, isRtl, rupees, strings} from '../../../shared/i18n.js';
import * as api from './api';
export type Row = Record<string, any>;
export type T = (key: string, params?: Record<string, unknown>) => string;
type Toast = {id: number; text: string; tone: 'ok' | 'bad'; code?: string};
type App = {me: Row | null; ready: boolean; lang: string; t: T; setLang: (l: string) => void; dark: boolean; toggleDark: () => void; route: string[]; go: (path: string) => void; rev: number; bump: () => void; live: boolean; online: boolean; toast: (text: string, tone?: 'ok' | 'bad', code?: string) => void; error: (e: unknown) => void; message: (e: unknown) => string; signIn: (token: string) => Promise<void>; signOut: () => Promise<void>; reload: () => Promise<void>; onCommand: (f: (p: Row) => void) => () => void; money: (n: number) => string};
const Ctx = createContext<App>(null!); export const useApp = () => useContext(Ctx);
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const parseRoute = () => location.hash.replace(/^#\/?/, '').split('?')[0].split('/').filter(Boolean).map(decodeURIComponent);

export function AppProvider({children}: {children: ReactNode}) {
  const [me, setMe] = useState<Row | null>(null), [ready, setReady] = useState(false), [lang, setLangState] = useState(read('awaaz-lang') || 'ur'), [dark, setDark] = useState(read('awaaz-theme') ? read('awaaz-theme') === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const [route, setRoute] = useState(parseRoute), [rev, setRev] = useState(0), [live, setLive] = useState(false), [online, setOnline] = useState(navigator.onLine), [toasts, setToasts] = useState<Toast[]>([]); const subs = useRef(new Set<(p: Row) => void>()), role = useRef<string | null>(null);
  const t = useCallback<T>((k, p) => translate(lang, k, p), [lang]), bump = useCallback(() => setRev(n => n + 1), []);
  const toast = useCallback((text: string, tone: 'ok' | 'bad' = 'ok', code?: string) => { const id = Math.random(); setToasts(x => [...x.slice(-2), {id, text, tone, code}]); setTimeout(() => setToasts(x => x.filter(y => y.id !== id)), tone === 'bad' ? 9000 : 3500); }, []);
  const message = useCallback((e: unknown) => { const code = e instanceof api.ApiError ? e.code : 'PROCESSING_FAILED'; return t(('err.' + code) in strings ? 'err.' + code : 'err.PROCESSING_FAILED'); }, [t]);
  const error = useCallback((e: unknown) => toast(message(e), 'bad', e instanceof api.ApiError ? e.code : undefined), [message, toast]);
  const load = useCallback(async () => { const m = await api.get('/me'); role.current = m.role; setMe(m); write('awaaz-session', '1'); const chosen = read('awaaz-lang'), fresh = (m.role === 'owner' && !m.name) || !m.language; if (fresh && chosen) { if (chosen !== m.language) await api.post('/me/language', {language: chosen}); setLangState(chosen); } else if (m.language) { setLangState(m.language); write('awaaz-lang', m.language); } }, []);
  const clear = useCallback(() => { api.setAccess(null); api.disconnect(); role.current = null; setMe(null); write('awaaz-session', '0'); }, []);
  useEffect(() => {
    api.listen(r => { if (role.current && r !== role.current) location.reload(); }, clear);
    (async () => { try { if (parseRoute()[0] !== 'i' && read('awaaz-session') === '1' && await api.refresh()) await load(); } catch { /* server not reachable: the login page explains it */ } finally { setReady(true); } })();
    const hash = () => { setRoute(parseRoute()); scrollTo(0, 0); }, on = () => { setOnline(true); bump(); }, off = () => setOnline(false); addEventListener('hashchange', hash); addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('hashchange', hash); removeEventListener('online', on); removeEventListener('offline', off); };
  }, [load, clear, bump]);
  useEffect(() => { const h = document.documentElement; h.lang = lang; h.dir = isRtl(lang) ? 'rtl' : 'ltr'; document.title = translate(lang, 'brand'); }, [lang]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#081522' : '#0B1F33'); }, [dark]);
  useEffect(() => {
    if (!me) return; let timer: ReturnType<typeof setTimeout>; const soon = () => { clearTimeout(timer); timer = setTimeout(bump, 120); };
    const s = api.connect({command: p => { subs.current.forEach(f => f(p)); if (p.status === 'done') soon(); }, notification: soon}); s.on('connect', () => { setLive(true); soon(); }); s.on('disconnect', () => setLive(false));
    return () => { clearTimeout(timer); setLive(false); api.disconnect(); };
  }, [me?.role, me?.id, me?.phone, bump]);
  // Polling keeps totals correct when a socket is blocked by a proxy or the network drops.
  useEffect(() => { if (!me) return; const i = setInterval(() => { if (!document.hidden && navigator.onLine) bump(); }, live ? 60000 : 8000); return () => clearInterval(i); }, [me, live, bump]);
  const app = useMemo<App>(() => ({me, ready, lang, t, dark, route, rev, bump, live, online, toast, error, message, money: rupees,
    setLang: l => { setLangState(l); write('awaaz-lang', l); if (me) api.post('/me/language', {language: l}).catch(error); }, toggleDark: () => setDark(d => { write('awaaz-theme', d ? 'light' : 'dark'); return !d; }), go: p => { location.hash = '#/' + p; },
    signIn: async token => { api.setAccess(token); await load(); }, signOut: async () => { try { await api.post('/auth/logout'); } catch { /* the local session still ends */ } clear(); location.hash = ''; }, reload: load,
    onCommand: f => { subs.current.add(f); return () => { subs.current.delete(f); }; }}), [me, ready, lang, t, dark, route, rev, bump, live, online, toast, error, message, load, clear]);
  return <Ctx value={app}>{children}
    <div className="no-print fixed bottom-20 lg:bottom-6 inset-x-4 z-[80] flex flex-col items-center gap-2 pointer-events-none" role="status" aria-live="polite">{toasts.map(x => <div key={x.id} className={'rise pointer-events-auto max-w-md rounded-xl px-4 py-3 text-sm font-medium shadow-lg ' + (x.tone === 'bad' ? 'bg-card border border-bad text-ink' : 'bg-navy text-white dark:border dark:border-line')}>{x.text}{x.code && <span className="block text-xs text-soft">{t('fix.code')}: <span className="num">{x.code}</span></span>}</div>)}</div></Ctx>;
}
/** Loads a resource and reloads it on live events. Old data stays visible while refreshing. */
export function useGet<D = any>(path: string | null) {
  const {rev, message} = useApp(), [state, set] = useState<{path: string | null; data?: D; error?: string; busy: boolean}>({path, busy: true}), [again, retry] = useState(0);
  useEffect(() => { if (!path) return; let on = true; set(s => ({...s, busy: true})); api.get<D>(path).then(data => { if (on) set({path, data, busy: false}); }, e => { if (on) set(s => ({path, data: s.path === path ? s.data : undefined, error: message(e), busy: false})); }); return () => { on = false; }; }, [path, rev, again]); // eslint-disable-line
  return {data: state.data, error: state.error, busy: state.busy, retry: () => retry(n => n + 1)};
}
export const uuid = (): string => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
export {api};
