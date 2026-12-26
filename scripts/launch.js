/**
 * START_AWAAZ.bat. Brings up only what is missing, in dependency order, and stays open as the
 * supervisor. It never stops a program it did not start and never creates a database silently.
 */
import {appendFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {spawn, spawnSync, fork} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
const root = new URL('../', import.meta.url), args = new Set(process.argv.slice(2)), here = p => new URL(p, root), path = p => decodeURIComponent(here(p).pathname).replace(/^\/(?=[A-Za-z]:)/, '');
const step = (n, t) => console.log('\n  [' + String(n).padStart(2) + '/17] ' + t), ok = t => console.log('          OK   ' + t), warn = t => console.log('          NOTE ' + t); let say;
class Stop extends Error {} const stop = (what, ...fix) => { throw new Stop(what + fix.map(f => '\n          -> ' + f).join('')); };
const ask = async q => { const r = createInterface({input: process.stdin, output: process.stdout}); try { return (await r.question('          ' + q + ' ')).trim(); } finally { r.close(); } };
const children = {}; let state = {}, statePath, ending = false;
const save = patch => { Object.assign(state, patch); writeFileSync(statePath, JSON.stringify(state, null, 1)); };

try {
  console.log('\n  AWAAZ BUSINESS V5\n  Run Your Business With Your Voice'); process.chdir(path('.'));
  step(1, 'Project folder'); if (!existsSync(here('src/server.js')) || !existsSync(here('public/index.html'))) stop('Project files are missing.', 'Extract the whole Awaaz_Business_V5 folder again.'); ok(path('.'));
  step(2, 'Node.js and npm'); const [major, minor] = process.versions.node.split('.').map(Number); if (major < 22 || (major === 22 && minor < 2)) stop('Node.js ' + process.version + ' is too old.', 'Install Node.js 24 LTS from nodejs.org.'); ok('Node ' + process.version);
  step(3, 'Dependencies'); const lock = createHash('sha256').update(readFileSync(here('package-lock.json'))).digest('hex'), stamp = here('node_modules/.awaaz-lock'), complete = existsSync(here('node_modules/mongodb')) && existsSync(here('node_modules/express'));
  if (!complete || (existsSync(stamp) && readFileSync(stamp, 'utf8') !== lock)) { console.log('          Installing (first start only, needs internet)...'); const r = spawnSync('npm ci --no-audit --no-fund', {shell: true, stdio: 'inherit'}); if (r.status) stop('Dependencies could not be installed.', 'Check the internet connection and run START_AWAAZ.bat again.'); } writeFileSync(stamp, lock); ok('ready');
  const L = await import('./lib.js'), S = await import('./services.js'); mkdirSync(L.stateDir, {recursive: true}); statePath = join(L.stateDir, 'state.json'); const stopFile = join(L.stateDir, 'stop.request'), configPath = join(L.stateDir, 'config.json'); rmSync(stopFile, {force: true}); try { state = JSON.parse(readFileSync(statePath, 'utf8')); } catch { state = {}; }
  if (!existsSync(here('.env.local'))) { const old = here('../awaaz-business/.env.local'); if (existsSync(old)) stop('.env.local is missing.', 'Copy it from your V4 folder: ..\\awaaz-business\\.env.local', 'Keeping the same file keeps your existing logins and database address.'); writeFileSync(here('.env.local'), readFileSync(here('.env.local.example'), 'utf8').replace(/^JWT_SECRET=.*$/m, 'JWT_SECRET=' + randomBytes(32).toString('hex')), {flag: 'wx'}); ok('created a private .env.local'); }
  L.loadEnv();
  step(4, 'FFmpeg / FFprobe'); const probe = S.findFfprobe(); if (probe) { process.env.FFPROBE_PATH = probe; ok(probe); } else warn('Not found. Typed commands work; voice needs it. Install FFmpeg and add it to PATH.');

  const uri = process.env.MONGO_URL || 'mongodb://127.0.0.1:27018/awaaz?directConnection=true', where = new URL(uri.replace('mongodb://', 'http://')), local = ['127.0.0.1', 'localhost'].includes(where.hostname), port = Number(where.port || 27017), dir = process.env.MONGO_DATA_DIR || join(process.env.LOCALAPPDATA || homedir(), 'AwaazMongoData'), set = process.env.MONGO_REPLICA_SET || 'awaazLocal'; let fresh = false;
  step(5, 'Database folder'); if (!local) ok('remote database ' + where.host); else if (existsSync(join(dir, 'WiredTiger'))) ok(dir); else if (await L.portOpen(port)) ok('database already running'); else {
    warn('No Awaaz database was found in ' + dir); warn('If you used Awaaz before on this computer, close this window and check MONGO_DATA_DIR or restore a backup.');
    if (!process.stdin.isTTY || await ask('Type CREATE to make a new empty database, or press Enter to stop:') !== 'CREATE') stop('No database. Nothing was created.', 'See docs/TROUBLESHOOTING.md, section "Database not found".'); if (existsSync(dir) && statSync(dir).isFile()) stop(dir + ' is a file.'); mkdirSync(dir, {recursive: true}); fresh = true; }
  step(6, 'Port ' + port); const open = await L.portOpen(port, where.hostname); ok(open ? 'in use - checking that it is MongoDB' : 'free');
  step(7, 'MongoDB replica set ' + set); if (open) { const h = await L.hello(uri, 4000); if (!h) stop('Port ' + port + ' is used by another program or MongoDB does not answer.', 'Close that program and try again. Nothing was changed.'); if (h.setName && h.setName !== set) stop('Port ' + port + ' has a different replica set: ' + h.setName, 'Check MONGO_URL in .env.local.'); if (!h.setName) stop('The MongoDB on port ' + port + ' was started without a replica set.', 'Close that MongoDB window, then run START_AWAAZ.bat again.'); ok('already running; left as it is'); }
  else if (local) {
    const exe = L.findMongod(); if (!exe) stop('MongoDB Server is not installed.', 'Install MongoDB Community Server, or set MONGOD_PATH in .env.local.'); const logFile = join(L.stateDir, 'mongod.log'); if (existsSync(logFile) && statSync(logFile).size > 20e6) renameSync(logFile, logFile + '.old');
    const child = spawn(exe, ['--dbpath', dir, '--port', String(port), '--bind_ip', '127.0.0.1', '--replSet', set, '--wiredTigerCacheSizeGB', '0.25', '--logpath', logFile, '--logappend'], {detached: true, stdio: 'ignore', windowsHide: true}); child.unref(); let died = false; child.on('exit', () => { died = true; }); save({mongo: {pid: child.pid, port, dir}});
    if (!await L.until(async () => died || await L.hello(uri, 1000), 60) || died) { save({mongo: null}); let why = ''; try { why = readFileSync(logFile, 'utf8').split('\n').filter(l => /"s":"[EF]"/.test(l)).slice(-2).map(l => { try { return JSON.parse(l).msg; } catch { return ''; } }).join('; '); } catch {} stop('MongoDB did not start.' + (why ? ' Reason: ' + why : ''), 'Your data was not changed. Log: ' + logFile, 'If another MongoDB is using the same folder, close it first.'); }
    if (fresh) { const {MongoClient} = await import('mongodb'), c = new MongoClient(uri); await c.connect(); await c.db('admin').command({replSetInitiate: {_id: set, members: [{_id: 0, host: '127.0.0.1:' + port}]}}); await c.close(); } ok('started');
  } else stop('MongoDB at ' + where.host + ' does not answer.', 'Start that server first.');
  step(8, 'Writable primary'); if (!await L.until(async () => (await L.hello(uri))?.isWritablePrimary, 60)) stop('MongoDB is running but has no writable primary.', 'Wait a minute and try again. The replica set was not reconfigured.', 'Log: ' + join(L.stateDir, 'mongod.log')); ok('ready for transactions');

  let cfg = S.config(); const keep = c => { cfg = {...cfg, ...c}; writeFileSync(configPath, JSON.stringify(cfg, null, 1)); }, wanted = Object.entries(S.PORTS), down = async () => { const out = []; for (const [n, p] of wanted) if (!await L.portOpen(p)) out.push([n, p]); return out; };
  step(9, 'AWS server'); let missing = args.has('--no-aws') ? [] : await down();
  if (args.has('--no-aws')) warn('Skipped. Voice, Redis and Kafka stay off unless they are already running.'); else if (!missing.length) ok('service ports are already forwarded');
  else {
    if ((!cfg.host || args.has('--host')) && process.stdin.isTTY) { const h = await ask('EC2 public address (press Enter to continue without AWS):'); if (h) { if (/^[\w.-]+$/.test(h)) keep({host: h.replace(/^.*@/, '')}); else warn('That address is not valid.'); } }
    if (!cfg.host) { missing = []; warn('No AWS address. Continuing without voice, Redis and Kafka.'); } else if (!await L.portOpen(22, cfg.host, 6000)) { missing = []; warn(cfg.host + ' does not answer. Start the EC2 instance, or run START_AWAAZ.bat --host for a new address. Continuing without it.'); } else ok(cfg.host + ' answers');
  }
  step(10, 'Secure tunnel'); const connect = async () => {
    const key = cfg.key || join(homedir(), '.ssh', 'awaaz-aws'); if (!existsSync(key)) { warn('SSH key not found: ' + key); return false; } const remote = {redis: 6379, kafka: 29092, whisper: 8000, ollama: 11434, ...cfg.remotePorts}, list = await down(); if (!list.length) return true;
    console.log('          If asked, type your key passphrase here. SSH reads it directly; Awaaz never sees or stores it.');
    const child = children.ssh = spawn('ssh', ['-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-o', 'ConnectTimeout=15', ...(process.stdin.isTTY ? [] : ['-o', 'BatchMode=yes']), '-i', key, ...list.flatMap(([n, p]) => ['-L', '127.0.0.1:' + p + ':127.0.0.1:' + remote[n]]), (cfg.user || 'ec2-user') + '@' + cfg.host], {stdio: 'inherit'}); let exited = false; child.on('error', () => { exited = true; }); child.on('exit', () => { exited = true; });
    const up = await L.until(async () => exited || !(await down()).length, 150); if (exited || !up) { child.kill(); delete children.ssh; warn('The tunnel did not open. Check the passphrase and the EC2 address. Continuing without AWS.'); return false; } save({ssh: {pid: child.pid}});
    child.on('exit', () => { if (ending) return; delete children.ssh; console.log('\n  AWS tunnel closed. Records are still saved locally. Restart Awaaz to reconnect voice.'); }); return true;
  }; if (missing.length) { if (await connect()) ok('open'); } else ok('nothing to open');
  for (const [n, name, check] of [[11, 'Redis', S.checkRedis], [12, 'Kafka', S.checkKafka], [13, 'Whisper', S.checkWhisper], [14, 'Ollama and Qwen', S.checkOllama]]) { step(n, name); const r = await check(); if (r.ok) ok(r.detail); else warn(r.detail + '. Awaaz still saves records without it.'); }

  step(15, 'Running copies of Awaaz'); const web = Number(process.env.PORT || 3000), url = 'http://localhost:' + web, browse = () => { if (!args.has('--no-browser') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], {stdio: 'ignore', detached: true, windowsVerbatimArguments: true}).unref(); };
  const running = await S.checkApp(); if (running.awaaz) { ok('already running: ' + running.detail); warn('If this is the older V4 window, close it first, then start V5.'); browse(); await leave(0); } if (await L.portOpen(web)) stop('Port ' + web + ' is used by another program.', 'Close it, or set PORT in .env.local. Awaaz never closes programs it did not start.'); ok('none');
  step(16, 'Awaaz application'); {
    const {MongoClient} = await import('mongodb'), {pending} = await import('../src/migrations.js'), c = new MongoClient(uri), name = process.env.MONGO_DB || 'awaaz'; await c.connect(); const db = c.db(name), todo = await pending(db), used = (await db.listCollections({}, {nameOnly: true}).toArray()).length; await c.close();
    if (todo.length && used) { console.log('          First start of a new version: saving a verified backup before the upgrade...'); const {backup} = await import('./backup.js'); ok('backup: ' + (await backup({uri, database: name})).dir); }
    const logPath = join(L.stateDir, 'app.log'); if (existsSync(logPath) && statSync(logPath).size > 5e6) renameSync(logPath, logPath + '.old'); const out = createWriteStream(logPath, {flags: 'a'});
    const app = children.app = fork(path('src/server.js'), [], {silent: true, windowsHide: true, env: {...process.env, MONGO_URL: uri, DEMO: 'false', PERSISTENT_DEMO: 'false'}}); let buffer = '';
    app.stdout.on('data', d => { buffer += d; let i; while ((i = buffer.indexOf('\n')) >= 0) { const line = buffer.slice(0, i); buffer = buffer.slice(i + 1); try { const e = JSON.parse(line); if (e.event === 'dev_otp') { console.log('\n  Login code for ' + e.phone + ':  ' + e.code + '   (development mode, valid 5 minutes)'); continue; } if (e.event === 'startup_failed') say = e; } catch {} out.write(line + '\n'); } }); app.stderr.on('data', d => appendFileSync(logPath, d)); save({app: {pid: app.pid}, supervisor: {pid: process.pid}});
    const ready = await new Promise(r => { app.on('message', m => m === 'ready' && r(true)); app.on('exit', () => r(false)); setTimeout(() => r(false), 60000).unref(); }); if (!ready) stop('The application did not start.' + (say ? ' Reason: ' + (say.hint || say.code) : ''), 'Log: ' + logPath); app.on('exit', code => { if (!ending) { console.log('\n  Awaaz stopped unexpectedly (code ' + code + '). Log: ' + logPath); void finish(1); } }); ok('version 5.0.0');
  }
  step(17, 'Browser'); browse(); ok(url); console.log('\n  Awaaz is running. Keep this window open. Login codes appear here.\n  To stop safely: press Ctrl+C here, or run STOP_AWAAZ.bat.\n');
  process.on('SIGINT', () => void finish(0)); process.on('SIGTERM', () => void finish(0)); setInterval(() => { if (existsSync(stopFile)) { rmSync(stopFile, {force: true}); void finish(0); } }, 700);
} catch (e) { console.log('\n          STOPPED  ' + (e instanceof Stop ? e.message : 'Unexpected problem: ' + e.message) + '\n'); await finish(1, true); }

/** Graceful end: app first, then the tunnel, then the database - but only the ones started here. */
async function finish(code, keepDatabase = false) {
  if (ending) return; ending = true; const mine = Boolean(children.app || children.ssh); if (!mine && keepDatabase) return leave(code); const L = await import('./lib.js'); if (children.app && children.app.exitCode === null) { console.log('\n  Stopping Awaaz...'); try { children.app.send('shutdown'); } catch {} if (!await L.until(() => children.app.exitCode !== null, 12, 200)) children.app.kill(); } if (children.ssh?.exitCode === null) children.ssh.kill();
  if (!keepDatabase) { const {stopMongo} = await import('./stop.js'); await stopMongo(state); state.mongo = null; } save({app: null, ssh: null, supervisor: null}); console.log('  Stopped. Your records are safe.\n'); await leave(code);
}
/** Lets sockets finish closing first; exiting at once can crash Node on Windows. */
async function leave(code) { await new Promise(r => setTimeout(r, 400)); process.exit(code); }
