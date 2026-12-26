/** Verified logical backup. Read-only on the database; writes a new folder every time. */
import {createHash} from 'node:crypto';
import {createReadStream, createWriteStream, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createGzip, createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {BSON, MongoClient} from 'mongodb';
import {loadEnv} from './lib.js';
export const SKIP = new Set(['otps', 'sessions']); // short-lived login secrets are never copied
export async function backup({uri, database, target = join(process.env.LOCALAPPDATA || '.', 'AwaazBackups')}) {
  const dir = join(target, 'awaaz-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)); const client = new MongoClient(uri, {serverSelectionTimeoutMS: 5000});
  try {
    await client.connect(); const db = client.db(database), manifest = {format: 'awaaz-backup-1', database, at: new Date().toISOString(), collections: {}}; mkdirSync(dir, {recursive: true});
    for (const {name} of await db.listCollections({type: 'collection'}, {nameOnly: true}).toArray()) {
      if (SKIP.has(name) || name.startsWith('system.')) continue; const file = name + '.ndjson.gz', gz = createGzip(), out = createWriteStream(join(dir, file)); gz.pipe(out); let n = 0; const sum = createHash('sha256');
      for await (const doc of db.collection(name).find()) { const line = BSON.EJSON.stringify(doc, {relaxed: false}) + '\n'; sum.update(line); n++; if (!gz.write(line)) await once(gz, 'drain'); } gz.end(); await once(out, 'finish');
      const indexes = (await db.collection(name).indexes()).filter(i => i.name !== '_id_').map(({v, ns, ...i}) => i); manifest.collections[name] = {count: n, sha256: sum.digest('hex'), indexes};
    }
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1)); await verify(dir, manifest); return {dir, manifest};
  } finally { await client.close(); }
}
export async function* lines(file) { for await (const l of createInterface({input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity})) if (l) yield l; }
export async function verify(dir, manifest) { for (const [name, c] of Object.entries(manifest.collections)) { const sum = createHash('sha256'); let n = 0; for await (const l of lines(join(dir, name + '.ndjson.gz'))) { sum.update(l + '\n'); n++; } if (n !== c.count || sum.digest('hex') !== c.sha256) throw Error('Backup verification failed for ' + name); } }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnv(); try { const r = await backup({uri: process.env.MONGO_URL, database: process.env.MONGO_DB || 'awaaz'}); console.log('\n  Backup saved and verified:\n  ' + r.dir + '\n'); for (const [k, c] of Object.entries(r.manifest.collections)) console.log('   ' + k.padEnd(22) + c.count); console.log('\n  It contains customer details. Keep it private.\n'); }
  catch (e) { console.error('\n  Backup did not finish: ' + (/ServerSelection|ECONNREFUSED/.test(e.name + e.message) ? 'the database is not running. Run START_AWAAZ.bat first.' : e.message) + '\n'); process.exit(1); }
}
