/** Real MongoDB: starts a disposable replica set in a temp folder, never touching existing data. */
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {tempMongo} from '../../scripts/lib.js';
const dir = mkdtempSync(join(tmpdir(), 'awaaz-mongo-')), port = Number(process.env.TEST_MONGO_PORT || 27028), db = await tempMongo(dir, port); let code = 1;
try { delete process.env.NODE_TEST_CONTEXT; const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', fileURLToPath(new URL('./mongo.test.js', import.meta.url))], {stdio: 'inherit', env: {...process.env, TEST_MONGO_URL: db.uri}}); code = r.status ?? 1; }
finally { await db.stop(); rmSync(dir, {recursive: true, force: true, maxRetries: 10, retryDelay: 500}); }
if (process.env.EVIDENCE) writeFileSync(process.env.EVIDENCE, JSON.stringify({suite: 'integration-mongodb', exitCode: code, at: new Date().toISOString()})); process.exit(code);
