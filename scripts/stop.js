/** STOP_AWAAZ.bat. Stops only processes recorded by the launcher and verified by their command line. */
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {MongoClient} from 'mongodb';
import {stateDir, until} from './lib.js';
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const commandLine = pid => { try { return execFileSync('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_Process -Filter "ProcessId=' + Number(pid) + '").CommandLine'], {windowsHide: true}).toString(); } catch { return ''; } };
/** Clean MongoDB shutdown through its own command, only when the recorded process still owns our data folder. */
export async function stopMongo(state) {
  const m = state.mongo; if (!m?.pid || !alive(m.pid)) return false; const line = commandLine(m.pid).toLowerCase(); if (!line.includes('mongod') || !line.includes(m.dir.toLowerCase())) return false;
  const c = new MongoClient('mongodb://127.0.0.1:' + m.port + '/?directConnection=true', {serverSelectionTimeoutMS: 4000}); try { await c.connect(); await c.db('admin').command({shutdown: 1, timeoutSecs: 10}); } catch { /* the connection closes during shutdown */ } finally { await c.close().catch(() => {}); } return Boolean(await until(() => !alive(m.pid), 30));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = join(stateDir, 'state.json'); if (!existsSync(file)) { console.log('\n  Awaaz was not started by START_AWAAZ.bat. Nothing to stop.\n'); process.exit(0); } const state = JSON.parse(readFileSync(file, 'utf8'));
  if (state.supervisor?.pid && alive(state.supervisor.pid) && commandLine(state.supervisor.pid).includes('launch.js')) { writeFileSync(join(stateDir, 'stop.request'), new Date().toISOString()); console.log('\n  Asking Awaaz to finish its work and stop...'); if (await until(() => !alive(state.supervisor.pid), 60)) { console.log('  Stopped safely.\n'); process.exit(0); } }
  let n = 0; for (const [name, mark] of [['app', 'server.js'], ['ssh', 'ssh']]) { const p = state[name]?.pid; if (p && alive(p) && commandLine(p).toLowerCase().includes(mark)) { process.kill(p); n++; console.log('  Stopped ' + name); } } if (await stopMongo(state)) { n++; console.log('  Database closed cleanly'); }
  writeFileSync(file, '{}'); console.log(n ? '\n  Done.\n' : '\n  Nothing was running.\n');
}
