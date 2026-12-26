import {useCallback, useEffect, useRef, useState} from 'react';
import {ApiError} from './api';
export const MAX_SECONDS = 28; // the speech service accepts at most 30 seconds
const TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];
/** Microphone capture. `levels` are measured from the live input; nothing is recorded before start(). */
export function useRecorder(onDone: (blob: Blob) => void, onError: (e: unknown) => void) {
  const [state, setState] = useState<'idle' | 'asking' | 'on'>('idle'), [seconds, setSeconds] = useState(0), [heard, setHeard] = useState(false), [levels, setLevels] = useState<number[]>(() => Array(40).fill(0)), [permission, setPermission] = useState<string>('prompt');
  const live = useRef<{rec: MediaRecorder; stream: MediaStream; ctx: AudioContext; frame: number; keep: boolean} | null>(null), wanted = useRef(false), done = useRef(onDone); done.current = onDone;
  useEffect(() => { let s: PermissionStatus | null = null; const f = () => setPermission(s!.state); navigator.permissions?.query({name: 'microphone' as PermissionName}).then(x => { s = x; f(); x.addEventListener('change', f); }).catch(() => {}); return () => s?.removeEventListener('change', f); }, []);
  const finish = useCallback((keep: boolean) => { wanted.current = false; const l = live.current; if (!l) { setState('idle'); return; } l.keep = keep; if (l.rec.state !== 'inactive') l.rec.stop(); }, []);
  const start = useCallback(async (silence: boolean) => {
    if (live.current) return; wanted.current = true; setState('asking'); setSeconds(0); setHeard(false);
    let stream: MediaStream;
    try { if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error(); stream = await navigator.mediaDevices.getUserMedia({audio: {channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true}}); }
    catch (e) { setState('idle'); onError(new ApiError((e as Error).name === 'NotAllowedError' ? 'MIC_DENIED' : 'MIC_MISSING')); return; }
    if (!wanted.current) { stream.getTracks().forEach(t => t.stop()); setState('idle'); return; } // released before permission was granted
    const type = TYPES.find(x => MediaRecorder.isTypeSupported(x)), rec = new MediaRecorder(stream, {...(type ? {mimeType: type} : {}), audioBitsPerSecond: 64000}), ctx = new AudioContext(), an = ctx.createAnalyser(), chunks: Blob[] = []; an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
    const me = live.current = {rec, stream, ctx, frame: 0, keep: true}, data = new Float32Array(an.fftSize), began = performance.now(); let quiet = 0, spoke = 0, floor = 0.01, last = began, shown = 0;
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => { cancelAnimationFrame(me.frame); stream.getTracks().forEach(t => t.stop()); void ctx.close(); live.current = null; setState('idle'); setLevels(Array(40).fill(0)); if (me.keep && chunks.length) done.current(new Blob(chunks, {type: (type || rec.mimeType || 'audio/webm').split(';')[0]})); };
    const loop = (now: number) => {
      an.getFloatTimeDomainData(data); let sum = 0; for (const v of data) sum += v * v; const rms = Math.sqrt(sum / data.length), dt = now - last; last = now;
      // Speech is anything clearly above the room's own noise floor, which is tracked continuously.
      const voice = rms > Math.max(0.012, floor * 2.6); if (!voice) floor = floor * 0.97 + rms * 0.03; if (voice) { spoke += dt; quiet = 0; if (spoke > 180) setHeard(true); } else quiet += dt;
      if (now - shown > 60) { shown = now; setLevels(l => [...l.slice(1), Math.min(1, rms * 9)]); setSeconds(Math.floor((now - began) / 1000)); }
      if ((now - began) / 1000 >= MAX_SECONDS || (silence && spoke > 350 && quiet > 1500)) { finish(true); return; } me.frame = requestAnimationFrame(loop);
    };
    rec.start(250); setState('on'); me.frame = requestAnimationFrame(loop);
  }, [finish, onError]);
  useEffect(() => () => { wanted.current = false; const l = live.current; if (l) { l.keep = false; if (l.rec.state !== 'inactive') l.rec.stop(); } }, []);
  return {state, seconds, heard, levels, permission, start, stop: () => finish(true), cancel: () => finish(false)};
}
