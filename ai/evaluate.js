/**
 * Real-audio evaluation against the running speech service. Usage: npm run evaluate [-- --language=ur --no-model]
 * Only recordings that exist are scored. Missing recordings are reported as "not recorded", never estimated.
 */
import {accessSync, copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {loadEnv, root} from '../scripts/lib.js';
import {findFfprobe} from '../scripts/services.js';
import {pipeline} from '../src/ai.js';
import {matches} from '../tests/language/cases.js';
import {scoreRow, summarise} from './metrics.js';
loadEnv(); process.env.FFPROBE_PATH ||= findFfprobe() || ''; const option = k => process.argv.find(a => a.startsWith('--' + k + '='))?.split('=')[1], only = option('language');
const manifest = JSON.parse(readFileSync(join(root, 'ai/evaluation-manifest.json'), 'utf8')).filter(r => !only || r.language === only), dir = join(root, 'ai'), exists = f => { try { accessSync(join(dir, f)); return true; } catch { return false; } }, have = manifest.filter(r => exists(r.file)), rows = []; let service = null;
if (have.length) { try { service = await (await fetch((process.env.ASR_URL || 'http://127.0.0.1:18000').replace(/\/$/, '') + '/health', {signal: AbortSignal.timeout(5000)})).json(); } catch { console.error('The speech service is not reachable. Start Awaaz with the AWS tunnel first. Nothing was scored.'); process.exit(1); } mkdirSync(join(root, 'tmp-audio'), {recursive: true}); }
for (const r of have) {
  const copy = join(root, 'tmp-audio', randomUUID() + '.webm'); copyFileSync(join(dir, r.file), copy); let transcript = '', actions = null, complete = false, assumed, method, error, meta = {}; const start = performance.now(); // the pipeline deletes its input, so it gets a copy
  try { const p = await pipeline({path: copy, language: r.language, allowModel: !process.argv.includes('--no-model')}); ({transcript, actions, assumed, method} = p); meta = {route: p.asrRoute, model: p.asrModel, timings: p.timings}; complete = true; } catch (e) { error = e.message; transcript = e.transcription?.transcript || ''; actions = e.transcription?.partial || null; meta = {route: e.transcription?.asrRoute, model: e.transcription?.asrModel, timings: e.transcription?.timings}; if (['ASR_UNAVAILABLE', 'FFPROBE_MISSING'].includes(error)) { console.error('Stopped: ' + error + '. Nothing was saved.'); process.exit(1); } }
  const ms = Math.round(performance.now() - start), exact = matches(r.expected, complete ? {actions, assumed, missing: []} : null), s = scoreRow({reference: r.reference, expected: r.expected, transcript, actions, complete, ms, exact}); rows.push({...r, transcript, actions, method, error, ...meta, ...s}); console.log((exact ? 'correct ' : 'WRONG   ') + r.language + ' ' + r.id + '  ' + ms + ' ms');
}
const languages = [...new Set(manifest.map(r => r.language))], summary = Object.fromEntries(languages.map(l => { const planned = manifest.filter(r => r.language === l).length, done = rows.filter(r => r.language === l); return [l, done.length ? {status: done.length < 30 ? 'partial' : 'evaluated', planned, routes: [...new Set(done.map(r => r.route))], ...summarise(done)} : {status: 'not evaluated: no recordings', planned, recordings: 0}]; }));
const report = {kind: 'real recordings, live speech service', at: new Date().toISOString(), service: service && {status: service.status, languages: service.languages}, overall: rows.length ? summarise(rows) : null, summary}; const file = join(root, 'evidence', 'audio-evaluation.json'); mkdirSync(join(root, 'evidence'), {recursive: true}); writeFileSync(file, JSON.stringify(report, null, 1)); if (rows.length) writeFileSync(join(dir, 'recordings', 'results-private.json'), JSON.stringify(rows, null, 1));
console.table(Object.fromEntries(languages.map(l => [l, {status: summary[l].status, recorded: summary[l].recordings + '/' + summary[l].planned, WER: summary[l].wer, CER: summary[l].cer, intent: summary[l].intentAccuracy, amount: summary[l].amountAccuracy, success: summary[l].endToEndSuccess, P95: summary[l].p95Ms}]))); console.log('Summary saved to evidence/audio-evaluation.json');
