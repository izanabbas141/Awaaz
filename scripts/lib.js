/** Shared helpers for the operational scripts. */
import {existsSync, readdirSync} from 'node:fs';
import {execFileSync, spawn} from 'node:child_process';
import {createConnection} from 'node:net';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import dotenv from 'dotenv';
import {MongoClient} from 'mongodb';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const loadEnv = () => { dotenv.config({path: join(root, '.env.local'), quiet: true}); dotenv.config({path: join(root, '.env'), quiet: true}); };
export const stateDir = join(process.env.LOCALAPPDATA || root, 'AwaazLauncher');
export const portOpen = (port, host = '127.0.0.1', ms = 800) => new Promise(r => { const s = createConnection({port, host}); const end = v => { s.destroy(); r(v); }; s.setTimeout(ms, () => end(false)); s.on('connect', () => end(true)); s.on('error', () => end(false)); });
export const until = async (fn, seconds, every = 500) => { const end = Date.now() + seconds * 1000; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await new Promise(r => setTimeout(r, every)); } };
export function which(name) { try { return execFileSync(process.platform === 'win32' ? 'where.exe' : 'which', [name], {stdio: ['ignore', 'pipe', 'ignore']}).toString().split(/\r?\n/)[0].trim() || null; } catch { return null; } }
/** mongod from MONGOD_PATH, PATH, or the newest standard Windows installation. */
export function findMongod() {
  if (process.env.MONGOD_PATH && existsSync(process.env.MONGOD_PATH)) return process.env.MONGOD_PATH; const onPath = which('mongod'); if (onPath) return onPath;
  const base = join(process.env.ProgramFiles || 'C:/Program Files', 'MongoDB', 'Server'); if (!existsSync(base)) return null;
  return readdirSync(base).sort((a, b) => parseFloat(b) - parseFloat(a)).map(v => join(base, v, 'bin', 'mongod.exe')).find(existsSync) || null;
}
export async function hello(uri, ms = 1500) { const c = new MongoClient(uri, {serverSelectionTimeoutMS: ms, directConnection: true}); try { await c.connect(); return await c.db('admin').command({hello: 1}); } catch { return null; } finally { await c.close(); } }
/** Starts a disposable replica set for tests. Never points at an existing data folder. */
export async function tempMongo(dir, port, set = 'awaazTest') {
  const exe = findMongod(); if (!exe) throw Error('mongod not found'); if (await portOpen(port)) throw Error('port ' + port + ' busy');
  const child = spawn(exe, ['--dbpath', dir, '--port', String(port), '--bind_ip', '127.0.0.1', '--replSet', set, '--wiredTigerCacheSizeGB', '0.25'], {stdio: 'ignore', windowsHide: true}), uri = 'mongodb://127.0.0.1:' + port + '/?directConnection=true';
  if (!await until(() => hello(uri), 40)) { child.kill(); throw Error('temporary mongod did not start'); }
  const c = new MongoClient(uri); await c.connect(); await c.db('admin').command({replSetInitiate: {_id: set, members: [{_id: 0, host: '127.0.0.1:' + port}]}}); await c.close(); if (!await until(async () => (await hello(uri))?.isWritablePrimary, 40)) { child.kill(); throw Error('no primary'); }
  return {uri, stop: async () => { const k = new MongoClient(uri); await k.connect(); await k.db('admin').command({shutdown: 1}).catch(() => {}); await k.close().catch(() => {}); await until(() => child.exitCode !== null, 20); if (child.exitCode === null) child.kill(); }};
}
