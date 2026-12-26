import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react';
import {Mic, MicOff, Square, Check, Send, SquarePen, RotateCcw} from 'lucide-react';
import {LANG_NAMES} from '../../../shared/i18n.js';
import {api, useApp, useGet, uuid, type Row} from '../lib/app';
import {addDraft} from '../lib/drafts';
import {MAX_SECONDS, useRecorder} from '../lib/recorder';
import {Num, Spinner, Switch} from './ui';
import {CommandCard} from './command';
import {useAction} from './forms';

const VOICE = ['ur', 'pa', 'ps', 'sd', 'skr'], STEPS = ['v.recording', 'v.transcribing', 'v.understanding', 'v.validating', 'v.waiting', 'v.done'];
const saved = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const FINAL = ['ready', 'clarification', 'done', 'failed', 'cancelled', 'expired'];
export function Voice({initial = '', compact}: {initial?: string; compact?: boolean}) {
  const {t, lang, me, error, onCommand, online, toast, bump} = useApp(), openForm = useAction(), {data: health} = useGet<Row>('/health');
  const [speech, setSpeech] = useState(() => saved('awaaz-speech', lang === 'en' ? 'ur' : lang)), [auto, setAuto] = useState(saved('awaaz-silence', '1') === '1'), [hold, setHold] = useState(saved('awaaz-hold', '0') === '1'), [detect, setDetect] = useState(true);
  const [text, setText] = useState(initial), [command, setCommand] = useState<Row | null>(null), [sending, setSending] = useState(false), [lost, setLost] = useState<{blob: Blob; key: string} | null>(null), current = useRef<string | null>(null), result = useRef<HTMLDivElement>(null);
  useEffect(() => { if (initial) setText(initial); }, [initial]);
  const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* optional */ } };
  const pull = useCallback(async (id: string) => { try { const c = await api.get('/commands/' + id); if (current.current === id) setCommand(c); return FINAL.includes(c.status); } catch { return false; } }, []);
  const busy = Boolean(command && !FINAL.includes(command.status));
  useEffect(() => onCommand(p => { if (p.id !== current.current) return; if (p.stage) setCommand(c => c && c.id === p.id && !FINAL.includes(c.status) ? {...c, status: 'understanding', stage: p.stage} : c); void pull(p.id); }), [onCommand, pull]);
  useEffect(() => { if (!busy || !command) return; const id = command.id, i = setInterval(() => void pull(id), 1200); return () => clearInterval(i); }, [busy, command?.id, pull]);
  useEffect(() => { if (command && FINAL.includes(command.status)) { result.current?.scrollIntoView({block: 'nearest', behavior: 'smooth'}); if (command.status === 'done') bump(); } }, [command?.id, command?.status, bump]);
  const track = (c: Row) => { current.current = c.id; setCommand(c); };
  const send = async (blob: Blob, key = uuid()) => { setSending(true); setLost(null); setCommand(null); try { const d = new FormData(); d.append('language', speech); d.append('clientKey', key); d.append('audio', blob, 'command'); track(await api.post('/commands/audio', d)); } catch (e) { setLost({blob, key}); error(e); } finally { setSending(false); } };
  const rec = useRecorder(b => void send(b), error), on = rec.state === 'on';
  const sendText = async (value: string, e?: FormEvent) => {
    e?.preventDefault(); if (!value.trim()) return;
    if (!online) { addDraft(me!.id, {id: uuid(), text: value.trim(), lang: speech, at: new Date().toISOString()}); setText(''); toast(t('off.saved')); return; }
    const old = command; setSending(true); try { track(await api.post('/commands/text', {text: value.trim(), language: speech, auto: detect, clientKey: uuid()})); setText(''); if (old && ['ready', 'clarification'].includes(old.status)) api.post('/commands/' + old.id + '/decision', {decision: 'cancel'}).catch(() => {}); } catch (x) { error(x); } finally { setSending(false); }
  };
  const route = health?.voiceLanguages?.[speech]?.route, demo = health?.voice === 'simulated', down = health && health.voice === 'unavailable';
  const model = !health ? ['info', 'v.checking'] : demo ? ['warn', 'sv.simulated'] : down ? ['bad', 'v.unavailable'] : route === 'dedicated' ? ['ok', 'v.dedicated'] : route ? ['warn', 'v.fallback'] : ['ok', 'sv.ok'];
  const step = on ? 0 : sending ? 0 : busy ? ({transcribing: 1, understanding: 2, validating: 3} as Record<string, number>)[command!.stage as string] ?? 1 : command ? ['ready', 'clarification'].includes(command.status) ? 4 : command.status === 'done' ? 5 : -1 : -1;
  const label = rec.state === 'asking' ? 'v.micAsk' : on ? rec.heard ? 'v.recording' : 'v.listening' : sending ? 'v.uploading' : busy ? STEPS[step] : hold ? 'v.hold' : 'v.tap', blocked = rec.permission === 'denied';
  const press = () => on ? rec.stop() : void rec.start(auto && !hold), off = sending || busy || !online || demo;
  const handlers = hold ? {onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); void rec.start(false); }, onPointerUp: rec.stop, onPointerCancel: rec.cancel, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); void rec.start(false); } }, onKeyUp: (e: React.KeyboardEvent) => { if (e.key === ' ') rec.stop(); }} : {onClick: press};
  return <div className="space-y-5">
    <div className={'card grid gap-6 ' + (compact ? 'p-5' : 'p-6 sm:p-8')}>
      <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm font-semibold"><span className="text-soft">{t('v.lang')}</span><select className="field !w-auto !min-h-10 !py-1" value={speech} disabled={on || busy} onChange={e => { setSpeech(e.target.value); keep('awaaz-speech', e.target.value); }}>{VOICE.map(l => <option key={l} value={l}>{LANG_NAMES[l as 'ur']}</option>)}</select></label>
        <span className="flex items-center gap-2 text-sm text-soft"><i className={'size-2 rounded-full ' + ({ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad', info: 'bg-info'}[model[0]])} aria-hidden />{t(model[1])}</span></div>
      <div className="grid justify-items-center gap-3 text-center">
        <button type="button" {...handlers} disabled={off && !on} aria-pressed={on} aria-label={t(on ? 'v.stop' : label)} className={'size-24 sm:size-28 rounded-full grid place-items-center select-none touch-none transition-colors ' + (on ? 'bg-bad text-white dark:text-[#2A0808] pulse' : 'bg-brand text-brand-ink hover:brightness-110')}>{sending || busy ? <Spinner size={34} /> : on ? <Square size={32} fill="currentColor" /> : blocked ? <MicOff size={38} /> : <Mic size={40} />}</button>
        <div className="flex items-center gap-[3px] h-12" dir="ltr" aria-hidden>{rec.levels.map((l, i) => <i key={i} className={'w-1 rounded-full ' + (on ? 'bg-accent' : 'bg-line')} style={{height: Math.max(4, l * 48)}} />)}</div>
        <p className="font-semibold text-lg" role="status">{t(label)}{on && <Num className="ms-2 text-soft">{rec.seconds} / {MAX_SECONDS}</Num>}</p>
        <p className="text-sm text-soft">{blocked ? t('v.micBlocked') : rec.permission === 'granted' ? t('v.micReady') : t('v.micAsk')} · {t('privacy')}</p>
        {lost && !sending && <button className="btn btn-main" onClick={() => void send(lost.blob, lost.key)}><RotateCcw size={16} />{t('retry')}</button>}
      </div>
      {(step >= 0) && <ol className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">{STEPS.filter((_, i) => i > 1 || command?.source !== 'text').map(s => { const i = STEPS.indexOf(s), done = i < step || step === 5; return <li key={s} aria-current={i === step ? 'step' : undefined} className={'flex items-center gap-1.5 ' + (i === step ? 'font-semibold text-accent' : done ? 'text-ink' : 'text-soft')}>{done ? <Check size={15} /> : <i className={'size-2 rounded-full ' + (i === step ? 'bg-accent' : 'bg-line')} />}{t(s)}</li>; })}</ol>}
      <form onSubmit={e => void sendText(text, e)} className="flex gap-2 max-sm:flex-col"><input dir={text ? 'auto' : undefined} className="field" aria-label={t('v.type')} placeholder={t('v.typeHint')} value={text} maxLength={1000} onChange={e => setText(e.target.value)} /><button className="btn btn-main" disabled={sending || busy || !text.trim()}><Send size={16} className="rtl:-scale-x-100" />{t('v.sendText')}</button><button type="button" className="btn btn-line" onClick={() => openForm({type: 'invoice.create'})}><SquarePen size={16} />{t('v.form')}</button></form>
      {!compact && <div className="grid sm:grid-cols-3 gap-x-8 text-sm border-t pt-3"><Switch on={hold} set={v => { setHold(v); keep('awaaz-hold', v ? '1' : '0'); }} label={t('v.hold')} /><Switch on={auto} set={v => { setAuto(v); keep('awaaz-silence', v ? '1' : '0'); }} label={t('v.autoStop')} /><Switch on={detect} set={setDetect} label={t('v.auto')} /></div>}
    </div>
    {command && FINAL.includes(command.status) && command.status !== 'cancelled' && <div ref={result} className="card p-5 sm:p-6"><CommandCard command={command} set={setCommand} finished={bump} again={v => void sendText(v)} />{command.timings && <p className="mt-4 text-xs text-soft"><span>{t('v.time', {s: (command.timings.totalMs / 1000).toFixed(1)})}</span>{command.asrModel && <Num className="ms-3">{command.asrModel}</Num>}</p>}</div>}
  </div>;
}
