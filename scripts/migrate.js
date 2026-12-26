/** Backs up, then applies pending additive migrations. The app also applies them at start. */
import {MongoClient} from 'mongodb';
import {loadEnv} from './lib.js';
import {backup} from './backup.js';
import {migrate, pending} from '../src/migrations.js';
loadEnv(); const database = process.env.MONGO_DB || 'awaaz', client = new MongoClient(process.env.MONGO_URL, {serverSelectionTimeoutMS: 5000});
try { await client.connect(); const db = client.db(database), todo = await pending(db); if (!todo.length) console.log('No pending migrations.'); else { const b = await backup({uri: process.env.MONGO_URL, database}); console.log('Backup: ' + b.dir); await migrate(db, id => console.log('Applied ' + id)); } } catch (e) { console.error('Migration did not finish: ' + e.message); process.exitCode = 1; } finally { await client.close(); }
