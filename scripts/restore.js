/** Restores into a NEW database name. It refuses to touch a database that already has data. */
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {BSON, MongoClient} from 'mongodb';
import {loadEnv} from './lib.js';
import {lines, verify} from './backup.js';
export async function restore({uri, dir, database}) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')); if (manifest.format !== 'awaaz-backup-1') throw Error('This is not an Awaaz backup folder.'); await verify(dir, manifest); const client = new MongoClient(uri, {serverSelectionTimeoutMS: 5000});
  try {
    await client.connect(); const db = client.db(database); if ((await db.listCollections({}, {nameOnly: true}).toArray()).length) throw Error('Database "' + database + '" already exists. Choose a new name; nothing was changed.');
    for (const [name, c] of Object.entries(manifest.collections)) { let batch = []; const flush = async () => { if (batch.length) await db.collection(name).insertMany(batch); batch = []; }; for await (const l of lines(join(dir, name + '.ndjson.gz'))) { batch.push(BSON.EJSON.parse(l, {relaxed: false})); if (batch.length === 500) await flush(); } await flush(); if (!c.count) await db.createCollection(name); for (const {key, name: n, ...o} of c.indexes) await db.collection(name).createIndex(key, {name: n, ...o}); if (await db.collection(name).countDocuments() !== c.count) throw Error('Count mismatch in ' + name); }
    return manifest;
  } finally { await client.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadEnv(); const [dir, name] = process.argv.slice(2); if (!dir) { console.error('Use: npm run restore -- "<backup folder>" [new-database-name]'); process.exit(1); } const database = name || 'awaaz_restored_' + new Date().toISOString().replace(/\D/g, '').slice(0, 12);
  try { await restore({uri: process.env.MONGO_URL, dir, database}); console.log('\n  Restored into database "' + database + '".\n  To use it, set MONGO_DB=' + database + ' in .env.local and restart Awaaz. The old database is unchanged.\n'); } catch (e) { console.error('\n  Restore did not finish: ' + e.message + '\n'); process.exit(1); }
}
