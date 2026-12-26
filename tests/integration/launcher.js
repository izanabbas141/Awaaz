/** Runs the real START/STOP scripts against a throw-away database folder, ports and state folder. */
import {mkdtempSync, mkdirSync, rmSync, existsSync, readFileSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {root, tempMongo, until, hello, portOpen} from '../../scripts/lib.js';
const home = mkdtempSync(join(tmpdir(), 'awaaz-launch-')), data = join(home, 'data'), port = 27029, web = 3055, uri = 'mongodb://127.0.0.1:' + port + '/awaaz?directConnection=true';
const env = {...process.env, LOCALAPPDATA: home, MONGO_DATA_DIR: data, MONGO_URL: uri, MONGO_DB: 'awaaz_launch', PORT: String(web), CORS_ORIGIN: 'http://localhost:' + web, JWT_SECRET: 'launcher-test-only-'.padEnd(48, 'x'), REDIS_URL: 'redis://127.0.0.1:1', KAFKA_BROKERS: '127.0.0.1:1', ASR_URL: 'http://127.0.0.1:1', OLLAMA_URL: 'http://127.0.0.1:1'};
const LIMIT = setTimeout(() => { console.error('Timed out'); p?.kill(); process.exit(1); }, 400000); LIMIT.unref();
const start = () => { const p = spawn(process.execPath, [join(root, 'scripts/launch.js'), '--no-aws', '--no-browser'], {env, windowsHide: true}); p.text = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { p.text += d; }); return p; }, up = p => until(() => p.text.includes('Awaaz is running') || p.exitCode !== null, 120), ended = p => until(() => p.exitCode !== null, 60); const check = (name, ok, p) => { if (!ok) { console.log(p?.text); throw Error('FAILED: ' + name); } console.log('  ok  ' + name); };
let p;
try {
  p = start(); await ended(p); check('no database: refuses to create one silently', p.exitCode === 1 && /Nothing was created/.test(p.text) && !existsSync(data), p);
  mkdirSync(data); await (await tempMongo(data, port, 'awaazLocal')).stop();
  const blocker = createServer(s => s.destroy()).listen(web, '127.0.0.1'); await until(() => portOpen(web), 5); p = start(); await ended(p); check('foreign program on the app port: explained, not closed', p.exitCode === 1 && /used by another program/.test(p.text) && blocker.listening, p); await new Promise(r => blocker.close(r));
  p = start(); await up(p); check('starts existing replica set and the app', /Awaaz is running/.test(p.text), p); const h = await (await fetch(`http://127.0.0.1:${web}/api/health`)).json(); check('live profile, MongoDB storage, honest degraded services', h.storage === 'mongodb' && h.mode === 'services' && h.eventBus === 'direct-fallback' && h.cache !== 'redis', {text: JSON.stringify(h)});
  await fetch(`http://127.0.0.1:${web}/api/auth/request`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({phone: '03001234567'})}); await until(() => /Login code for/.test(p.text), 5); const code = /(\d{6}) {3}\(development/.exec(p.text)?.[1], log = readFileSync(join(home, 'AwaazLauncher', 'app.log'), 'utf8'); check('login code shown in the window but never in the log file', code && !log.includes(code) && !log.includes('dev_otp'), p);
  const second = start(); await ended(second); check('second start detects the running copy', second.exitCode === 0 && /already running/.test(second.text) && p.exitCode === null, second);
  const s = spawnSync(process.execPath, [join(root, 'scripts/stop.js')], {env, encoding: 'utf8'}); await ended(p); check('STOP ends app and its own database cleanly', /Stopped safely/.test(s.stdout) && p.exitCode === 0 && !await portOpen(web) && !await hello(uri), {text: s.stdout + p.text});
  const external = await tempMongoExisting(); p = start(); await up(p); spawnSync(process.execPath, [join(root, 'scripts/stop.js')], {env}); await ended(p); check('a database started elsewhere is left running', Boolean(await hello(uri)), p); await external(); console.log('\n  Launcher checks passed.'); assert.ok(true);
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { if (p && p.exitCode === null) { spawnSync(process.execPath, [join(root, 'scripts/stop.js')], {env}); if (!await ended(p)) p.kill(); } rmSync(home, {recursive: true, force: true, maxRetries: 10, retryDelay: 500}); }
async function tempMongoExisting() { const {findMongod} = await import('../../scripts/lib.js'), {MongoClient} = await import('mongodb'), c = spawn(findMongod(), ['--dbpath', data, '--port', String(port), '--bind_ip', '127.0.0.1', '--replSet', 'awaazLocal'], {stdio: 'ignore', windowsHide: true}); await until(async () => (await hello(uri))?.isWritablePrimary, 40); return async () => { const k = new MongoClient(uri); await k.connect(); await k.db('admin').command({shutdown: 1}).catch(() => {}); await k.close().catch(() => {}); await until(() => c.exitCode !== null, 20); }; }
